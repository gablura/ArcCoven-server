// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { Test } from "forge-std/Test.sol";
import { SpendGuard } from "../src/SpendGuard.sol";
import { PolicyRegistry } from "../src/PolicyRegistry.sol";
import { AuditLog } from "../src/AuditLog.sol";

/// @dev 6-decimal USDC stand-in (same shape as SpendGuard.t.sol's mock).
contract MockUSDC6 {
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(balanceOf[from] >= amount, "MockUSDC: insufficient balance");
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "MockUSDC: insufficient allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

/// @dev An 18-decimal token — the native-scale representation. SpendGuard
/// must refuse it at deploy time (Step 5 decimals hardening).
contract MockToken18 {
    uint8 public constant decimals = 18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function transferFrom(address, address, uint256) external pure returns (bool) {
        return true;
    }
}

/// Contract v2 (Step 5): per-agent paused flag + deploy-time decimals
/// assertion. The rest of the v2 list (msg.sender check, reentrancy
/// guards, global pause, global ceiling, cap-increase timelock) already
/// existed and is pinned by SpendGuard.t.sol / Hardening.t.sol /
/// Reservation.t.sol.
contract ContractV2Test is Test {
    SpendGuard public spendGuard;
    PolicyRegistry public registry;
    AuditLog public auditLog;
    MockUSDC6 public usdc;

    address public admin = address(this);
    address public approver = address(0x1);
    address public agent = address(0x2);
    address public agent2 = address(0x5);
    address public counterparty = address(0x3);
    address public stranger = address(0x4);

    function setUp() public {
        usdc = new MockUSDC6();
        registry = new PolicyRegistry(admin);
        auditLog = new AuditLog(admin);
        spendGuard = new SpendGuard(admin, address(registry), address(auditLog), address(usdc));
        registry.setGuard(address(spendGuard), true);
        auditLog.setGuard(address(spendGuard), true);
        spendGuard.setApprover(approver, true);

        registry.setPolicy(agent, 1000 * 10 ** 6, 100 * 10 ** 6, 50 * 10 ** 6);
        registry.setAllowlist(agent, counterparty, true);
        registry.setPolicy(agent2, 1000 * 10 ** 6, 100 * 10 ** 6, 50 * 10 ** 6);
        registry.setAllowlist(agent2, counterparty, true);

        usdc.mint(agent, 100_000 * 10 ** 6);
        usdc.mint(agent2, 100_000 * 10 ** 6);
        vm.prank(agent);
        usdc.approve(address(spendGuard), type(uint256).max);
        vm.prank(agent2);
        usdc.approve(address(spendGuard), type(uint256).max);
    }

    // ---------- per-agent pause ----------

    function test_PausedAgent_CheckPolicyBlocked() public {
        registry.setAgentPaused(agent, true);
        (bool allowed, , string memory reason) = registry.checkPolicy(agent, counterparty, 10 * 10 ** 6);
        assertFalse(allowed);
        assertEq(reason, "agent paused");
    }

    function test_PausedAgent_RequestPaymentBlocked_NoFundsMove() public {
        registry.setAgentPaused(agent, true);
        uint256 before_ = usdc.balanceOf(counterparty);
        vm.prank(agent);
        uint256 requestId = spendGuard.requestPayment(agent, counterparty, 10 * 10 ** 6);
        assertEq(requestId, 0);
        assertEq(usdc.balanceOf(counterparty), before_);
    }

    function test_PausedAgent_QueuedRequestCannotSettle_ButCanBeRejected() public {
        // Escalate first (above the 50 USDC threshold), then pause.
        vm.prank(agent);
        uint256 requestId = spendGuard.requestPayment(agent, counterparty, 75 * 10 ** 6);
        assertGt(requestId, 0);

        registry.setAgentPaused(agent, true);

        // Settlement must refuse while paused (recordSpend is the arbiter).
        vm.prank(approver);
        vm.expectRevert("agent paused");
        spendGuard.approvePending(requestId);

        // Rejection stays available — the queue can always be emptied.
        vm.prank(approver);
        spendGuard.rejectPending(requestId);
    }

    function test_PausedAgent_ReserveReverts() public {
        registry.setAgentPaused(agent, true);
        vm.prank(address(spendGuard));
        vm.expectRevert("agent paused");
        registry.reserve(agent, 1, 10 * 10 ** 6);
    }

    function test_Unpause_RestoresPayments() public {
        registry.setAgentPaused(agent, true);
        registry.setAgentPaused(agent, false);
        vm.prank(agent);
        spendGuard.requestPayment(agent, counterparty, 10 * 10 ** 6);
        assertEq(usdc.balanceOf(counterparty), 10 * 10 ** 6);
    }

    function test_SetAgentPaused_OnlyAdmin() public {
        vm.prank(stranger);
        vm.expectRevert("not admin");
        registry.setAgentPaused(agent, true);
    }

    function test_Pause_DoesNotAffectOtherAgents() public {
        registry.setAgentPaused(agent, true);
        vm.prank(agent2);
        spendGuard.requestPayment(agent2, counterparty, 10 * 10 ** 6);
        assertEq(usdc.balanceOf(counterparty), 10 * 10 ** 6);
    }

    function test_Pause_PreservesCaps() public {
        registry.setAgentPaused(agent, true);
        registry.setAgentPaused(agent, false);
        (uint256 dailyCap, uint256 perTxCap, , , , , , , ) = registry.policies(agent);
        assertEq(dailyCap, 1000 * 10 ** 6);
        assertEq(perTxCap, 100 * 10 ** 6);
    }

    // ---------- decimals hardening ----------

    function test_SpendGuard_DeployReverts_WhenTokenHas18Decimals() public {
        MockToken18 wrongScale = new MockToken18();
        vm.expectRevert("USDC must use the 6-decimal ERC-20 interface");
        new SpendGuard(admin, address(registry), address(auditLog), address(wrongScale));
    }
}
