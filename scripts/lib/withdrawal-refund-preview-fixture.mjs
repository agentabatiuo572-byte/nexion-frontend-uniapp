const day = 86_400_000;
const scenarios = [
  { index: 1, nexRefunded: 9.123456, rounds: 2, refundedRounds: [1, 2], status: 'FAILED' },
  { index: 2, nexRefunded: 3, rounds: 1, refundedRounds: [1], status: 'FAILED' },
  { index: 3, nexRefunded: 3, rounds: 1, refundedRounds: [1], status: 'FAILED', legacy: true },
  { index: 4, nexRefunded: 3, rounds: 2, refundedRounds: [1], status: 'PROCESSING' },
  { index: 5, nexRefunded: 3, rounds: 2, refundedRounds: [1], status: 'CONFIRMED' },
  { index: 6, nexRefunded: 3, rounds: 2, refundedRounds: [2], status: 'FAILED' },
];

export function withdrawalRefundSamples(anchor) {
  const refundSecond = Math.floor(anchor / 1000) * 1000 - 60_000;
  const withdrawals = [];
  const billEntries = [];
  for (const { index, nexRefunded, rounds, refundedRounds, status, legacy } of scenarios) {
    const withdrawalNo = `WD-DEMO-2350${index}`;
    const createdAt = refundSecond - day - index * 60_000;
    const at = refundSecond - (index - 1) * 60_000;
    const refundedAt = new Date(at).toISOString();
    const amount = 20;
    const payoutRefundHistory = refundedRounds.map(payoutAttemptNo => ({
      payoutAttemptNo, usdtRefunded: amount, nexRefunded, refundedAt,
    }));
    function entry(payoutAttemptNo, asset, direction, amount, suffix, bizType, presentationCode, at) {
      const roundKey = payoutAttemptNo === 1 ? withdrawalNo : `${withdrawalNo}:R${payoutAttemptNo}`;
      const bizNo = `${roundKey}:${suffix}`;
      billEntries.push({ id: bizNo, bizNo, asset, direction, amount, amountExact: amount.toFixed(6), bizType,
        presentationCode, publicReference: withdrawalNo, status: 'SUCCESS', at, category: 'withdraw', remark: '',
        ...(legacy ? {} : { payoutAttemptNo }) });
    }
    // The R2-only sample has no readable ledger evidence for R1.
    for (let payoutAttemptNo = refundedRounds[0]; payoutAttemptNo <= rounds; payoutAttemptNo++) {
      const refundRecorded = refundedRounds.includes(payoutAttemptNo);
      const debitedAt = payoutAttemptNo === 1 ? createdAt : refundRecorded ? at : at + 1000;
      entry(payoutAttemptNo, 'USDT', 'OUT', amount, 'USDT:PRINCIPAL', 'WITHDRAW_NET_PRINCIPAL', 'withdrawPrincipal', debitedAt);
      entry(payoutAttemptNo, 'UVT', 'OUT', nexRefunded, 'NEX:OFFSET', 'WITHDRAW_FEE_OFFSET', 'withdrawFeeOffset', debitedAt);
      if (!refundRecorded) continue;
      entry(payoutAttemptNo, 'USDT', 'IN', amount, 'PAYOUT:USDT:REFUND', 'WITHDRAW_PAYOUT_REFUND', 'withdrawPayoutRefund', at);
      entry(payoutAttemptNo, 'UVT', 'IN', nexRefunded, 'PAYOUT:NEX:REFUND', 'WITHDRAW_PAYOUT_NEX_REFUND', 'withdrawPayoutNexRefund', at);
    }
    withdrawals.push({ withdrawalNo, amount, createdAt: new Date(createdAt).toISOString(), status,
      chain: 'USDT-BEP20', targetAddress: `0x${'1'.repeat(40)}`, idSource: 'server', riskRoute: 'manual',
      networkConfirmUsd: 1, networkFee: 1, penaltyFee: 0, grossFee: 1, feeWaived: 1, actualFee: 0,
      netReceive: amount, nexBurned: nexRefunded, nexRefunded, nexRefundedAt: refundedAt,
      useNexFeeOffset: true, policyVersion: index === 1 ? 'refund-snapshot-2' : 'refund-snapshot-1',
      ...(status === 'FAILED' ? { terminalReason: 'PAYOUT_FAILED' } : {}),
      ...(status === 'PROCESSING' ? { payoutDueAt: new Date(at + day).toISOString() } : {}),
      ...(status === 'CONFIRMED' ? { confirmedAt: new Date(at + 60_000).toISOString() } : {}),
      ...(legacy ? {} : { payoutRefundHistory }) });
  }
  return { withdrawals, billEntries };
}

export function demoWithdrawalRefundSamples(state) {
  return state.withdrawalRefundSamples === true && state.dataState !== 'empty' && state.accountDeletionState === 'follow'
    ? withdrawalRefundSamples(state.previewFactsAt)
    : { withdrawals: [], billEntries: [] };
}
