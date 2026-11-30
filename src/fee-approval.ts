import type { FeePreset, PolicyInput, PolicyQuote, SubmitInput, TransactionKit } from '@genlayer/transaction-kit'

const appealRounds = {low: 1, standard: 3, high: 5}

export const allocation = {leaderTimeunitsAllocation: 300n, validatorTimeunitsAllocation: 300n}
const quoteLifetime = 90_000

export type FeeReview = {quote: PolicyQuote; preset: FeePreset; expiresAt: number}
export type Approval = {review: FeeReview; gasCeiling: bigint | null}

export function parseGasCeiling(value: string) {
  if (!value) return null
  if (!/^[1-9][0-9]{0,15}$/.test(value)) throw Error('Enter a positive whole number of gas units.')
  return BigInt(value)
}

export async function estimateReview(kit: TransactionKit, tx: SubmitInput, preset: FeePreset, overrides: PolicyInput['overrides'], maxRotations: number): Promise<FeeReview> {
  const rotations = Array.from({length: appealRounds[preset] + 1}, () => BigInt(maxRotations))
  const quote = await kit.estimate({preset, overrides: {...overrides, rotations}}, tx)
  if (quote.verification.status !== 'verified' || !quote.verification.expectedHash) throw Error('The live fee policy could not be verified. Try a new quote.')
  if ((!quote.gasless && quote.feeValue <= 0n) || quote.userValue !== 0n || quote.distribution.totalMessageFees !== 0n) {
    throw Error('The quote contains an unexpected deposit or transfer.')
  }
  return {quote, preset, expiresAt: Date.now() + quoteLifetime}
}

export function verifyApproval(approval: Approval, latest: FeeReview, envelope: Record<string, string>) {
  if (Date.now() >= approval.review.expiresAt) throw Error('The fee quote expired. Review a new quote.')
  const {quote} = approval.review
  if (latest.preset !== approval.review.preset || latest.quote.total !== quote.total
    || latest.quote.verification.expectedHash !== quote.verification.expectedHash || latest.quote.gasless !== quote.gasless) {
    throw Error('The fee quote changed. Review a new quote before signing.')
  }
  if (BigInt(envelope.value ?? '0x0') !== quote.total) throw Error('The wallet deposit differs from the approved quote.')
  if (approval.gasCeiling !== null && (!envelope.gas || BigInt(envelope.gas) > approval.gasCeiling)) {
    throw Error('The estimated wallet gas exceeds your gas limit. Review the transaction again.')
  }
}
