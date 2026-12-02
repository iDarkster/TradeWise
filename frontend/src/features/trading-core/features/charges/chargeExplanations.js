/**
 * Plain-English explanations for the "How are these calculated?" panel. Keyed by
 * component code so a new schedule component only needs one entry here.
 */
export const CHARGE_EXPLANATIONS = {
  BROKERAGE:
    'The platform fee for placing the order. It is a percentage of the order value, with a minimum and often a maximum, so small orders are not free and large ones are not penalised.',
  STT: 'Securities Transaction Tax: a government tax charged on both buying and selling equity delivery trades. It is calculated on the order value.',
  EXCHANGE_TXN:
    'A fee the exchange charges for processing the trade. It is a very small percentage of the order value and applies to both buy and sell.',
  SEBI_FEE:
    'The SEBI turnover fee: a small regulatory charge on the order value that funds market regulation. It applies to both sides.',
  STAMP_DUTY:
    'Stamp duty: a state-level tax charged only when you buy, calculated on the order value. It is not charged when you sell.',
  DP_CHARGES:
    'Depository (DP) charges: a flat fee paid to the depository when shares leave your demat account, so it applies to sells only.',
  GST: 'GST: 18% on the charges that are taxable — brokerage, exchange transaction charges, the SEBI fee and DP charges. It is not charged on STT or stamp duty.',
};

export function explanationFor(code) {
  return CHARGE_EXPLANATIONS[code] ?? 'A charge applied by the active simulated charge schedule.';
}
