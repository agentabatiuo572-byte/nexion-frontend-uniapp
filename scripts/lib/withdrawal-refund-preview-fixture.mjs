const day = 86_400_000;

export function withdrawalRefundSamples(anchor) {
  const refundSecond = Math.floor(anchor / 1000) * 1000 - 60_000;
  const withdrawals = [];
  const billEntries = [];
  for (const [index, nexRefunded, rounds, legacy] of [[1, 9.123456, 2, false], [2, 3, 1, false], [3, 3, 1, true]]) {
    const withdrawalNo = `WD-DEMO-2350${index}`;
    const createdAt = refundSecond - day - index * 60_000;
    const at = refundSecond - (index - 1) * 60_000;
    const refundedAt = new Date(at).toISOString();
    const amount = 20;
    const payoutRefundHistory = [];
    function entry(roundKey, asset, direction, amount, suffix, bizType, presentationCode, at) {
      const bizNo = `${roundKey}:${suffix}`;
      billEntries.push({ id: bizNo, bizNo, asset, direction, amount, amountExact: amount.toFixed(6), bizType,
        presentationCode, publicReference: withdrawalNo, status: 'SUCCESS', at, category: 'withdraw', remark: '' });
    }
    for (let payoutAttemptNo = 1; payoutAttemptNo <= rounds; payoutAttemptNo++) {
      payoutRefundHistory.push({ payoutAttemptNo, usdtRefunded: amount, nexRefunded, refundedAt });
      const key = payoutAttemptNo === 1 ? withdrawalNo : `${withdrawalNo}:R${payoutAttemptNo}`;
      const debitedAt = payoutAttemptNo === 1 ? createdAt : at;
      entry(key, 'USDT', 'OUT', amount, 'USDT:PRINCIPAL', 'WITHDRAW_NET_PRINCIPAL', 'withdrawPrincipal', debitedAt);
      entry(key, 'UVT', 'OUT', nexRefunded, 'NEX:OFFSET', 'WITHDRAW_FEE_OFFSET', 'withdrawFeeOffset', debitedAt);
      entry(key, 'USDT', 'IN', amount, 'PAYOUT:USDT:REFUND', 'WITHDRAW_PAYOUT_REFUND', 'withdrawPayoutRefund', at);
      entry(key, 'UVT', 'IN', nexRefunded, 'PAYOUT:NEX:REFUND', 'WITHDRAW_PAYOUT_NEX_REFUND', 'withdrawPayoutNexRefund', at);
    }
    withdrawals.push({ withdrawalNo, amount, createdAt: new Date(createdAt).toISOString(), status: 'FAILED',
      chain: 'USDT-BEP20', targetAddress: `0x${'1'.repeat(40)}`, idSource: 'server', riskRoute: 'manual',
      networkConfirmUsd: 1, networkFee: 1, penaltyFee: 0, grossFee: 1, feeWaived: 1, actualFee: 0,
      netReceive: amount, nexBurned: nexRefunded, nexRefunded, nexRefundedAt: refundedAt,
      useNexFeeOffset: true, policyVersion: `refund-snapshot-${rounds}`, terminalReason: 'PAYOUT_FAILED',
      ...(legacy ? {} : { payoutRefundHistory }) });
  }
  return { withdrawals, billEntries };
}

export function demoWithdrawalRefundSamples(state) {
  return state.withdrawalRefundSamples === true && state.dataState !== 'empty' && state.accountDeletionState === 'follow'
    ? withdrawalRefundSamples(state.previewFactsAt)
    : { withdrawals: [], billEntries: [] };
}
