const day = 86_400_000;
const hour = 3_600_000;
const scenarios = [
  { index: 1, daysAgo: 2, nexRefunded: 9.123456, rounds: 2, refundedRounds: [1, 2], status: 'FAILED' },
  { index: 2, daysAgo: 1, nexRefunded: 3, rounds: 1, refundedRounds: [1], status: 'FAILED' },
  { index: 3, daysAgo: 3, nexRefunded: 3, rounds: 1, refundedRounds: [1], status: 'FAILED', legacy: true },
  { index: 4, daysAgo: 0, nexRefunded: 3, rounds: 2, refundedRounds: [1], status: 'PROCESSING' },
  { index: 5, daysAgo: 4, nexRefunded: 3, rounds: 2, refundedRounds: [1], status: 'CONFIRMED' },
  // Both rounds are posted; the withdrawal read cannot see the older receipt in this sample.
  { index: 6, daysAgo: 5, nexRefunded: 3, rounds: 2, refundedRounds: [1, 2], firstRefundLeadMs: 1000, historyStartsAt: 2, status: 'FAILED' },
  // USDT only: no UVT offset, so the 1 USDT network fee is paid and both refunds carry USDT alone.
  { index: 7, daysAgo: 6, nexRefunded: 0, rounds: 2, refundedRounds: [1, 2], status: 'FAILED' },
];

export function withdrawalRefundSamples(anchor) {
  const refundSecond = Math.floor(anchor / 1000) * 1000 - 60_000;
  const withdrawals = [];
  const billEntries = [];
  for (const scenario of scenarios) {
    const { index, daysAgo, nexRefunded, rounds, refundedRounds, firstRefundLeadMs = 0, historyStartsAt = 1, status, legacy } = scenario;
    const withdrawalNo = `WD-DEMO-2350${index}`;
    // Original applications fall on separate Vietnam business days; each retry follows its own refund.
    const at = refundSecond - daysAgo * day;
    const createdAt = at - 2 * hour;
    const refundedAt = new Date(at).toISOString();
    const amount = 20;
    // The UVT offset waives the network fee; without it the fee is debited as its own USDT leg.
    const offset = nexRefunded > 0;
    const actualFee = offset ? 0 : 1;
    const refundAt = payoutAttemptNo => payoutAttemptNo === 1 ? at - firstRefundLeadMs : at;
    const payoutRefundHistory = refundedRounds
      .filter(payoutAttemptNo => payoutAttemptNo >= historyStartsAt)
      .map(payoutAttemptNo => ({
        payoutAttemptNo, usdtRefunded: amount, nexRefunded, refundedAt: new Date(refundAt(payoutAttemptNo)).toISOString(),
      }));
    function entry(payoutAttemptNo, asset, direction, amount, suffix, bizType, presentationCode, at) {
      const roundKey = payoutAttemptNo === 1 ? withdrawalNo : `${withdrawalNo}:R${payoutAttemptNo}`;
      const bizNo = `${roundKey}:${suffix}`;
      billEntries.push({ id: bizNo, bizNo, asset, direction, amount, amountExact: amount.toFixed(6), bizType,
        presentationCode, publicReference: withdrawalNo, status: 'SUCCESS', at, category: 'withdraw', remark: '',
        ...(legacy ? {} : { payoutAttemptNo }) });
    }
    for (let payoutAttemptNo = 1; payoutAttemptNo <= rounds; payoutAttemptNo++) {
      const refundRecorded = refundedRounds.includes(payoutAttemptNo);
      const debitedAt = payoutAttemptNo === 1 ? createdAt : refundRecorded ? at : at + 1000;
      entry(payoutAttemptNo, 'USDT', 'OUT', amount - actualFee, 'USDT:PRINCIPAL', 'WITHDRAW_NET_PRINCIPAL', 'withdrawPrincipal', debitedAt);
      if (actualFee) entry(payoutAttemptNo, 'USDT', 'OUT', actualFee, 'USDT:NETWORK_FEE', 'WITHDRAW_NETWORK_FEE', 'withdrawNetworkFee', debitedAt);
      if (offset) entry(payoutAttemptNo, 'UVT', 'OUT', nexRefunded, 'NEX:OFFSET', 'WITHDRAW_FEE_OFFSET', 'withdrawFeeOffset', debitedAt);
      if (!refundRecorded) continue;
      entry(payoutAttemptNo, 'USDT', 'IN', amount, 'PAYOUT:USDT:REFUND', 'WITHDRAW_PAYOUT_REFUND', 'withdrawPayoutRefund', refundAt(payoutAttemptNo));
      if (offset) entry(payoutAttemptNo, 'UVT', 'IN', nexRefunded, 'PAYOUT:NEX:REFUND', 'WITHDRAW_PAYOUT_NEX_REFUND', 'withdrawPayoutNexRefund', refundAt(payoutAttemptNo));
    }
    withdrawals.push({ withdrawalNo, amount, createdAt: new Date(createdAt).toISOString(), status,
      chain: 'USDT-BEP20', targetAddress: `0x${'1'.repeat(40)}`, idSource: 'server', riskRoute: 'manual',
      networkConfirmUsd: 1, networkFee: 1, penaltyFee: 0, grossFee: 1, feeWaived: 1 - actualFee, actualFee,
      netReceive: amount - actualFee, nexBurned: nexRefunded, nexRefunded,
      nexRefundedAt: !offset ? null : legacy ? refundedAt : new Date(at + 8 * hour).toISOString().slice(0, -1),
      useNexFeeOffset: offset, policyVersion: index === 1 ? 'refund-snapshot-2' : 'refund-snapshot-1',
      ...(status === 'FAILED' ? { terminalReason: 'PAYOUT_FAILED' } : {}),
      ...(status === 'PROCESSING' ? { payoutDueAt: new Date(at + day).toISOString() } : {}),
      ...(status === 'CONFIRMED' ? { confirmedAt: new Date(at + 60_000).toISOString() } : {}),
      ...(legacy ? {} : { payoutAttemptNo: rounds, payoutRefundHistory }) });
  }
  return { withdrawals, billEntries };
}

export function demoWithdrawalRefundSamples(state) {
  return state.withdrawalRefundSamples === true && state.dataState !== 'empty' && state.accountDeletionState === 'follow'
    ? withdrawalRefundSamples(state.previewFactsAt)
    : { withdrawals: [], billEntries: [] };
}
