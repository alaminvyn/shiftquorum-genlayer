import { abi, isSuccessful } from 'genlayer-js'
import type { Recovery } from './model'
import type { Hex, Receipt } from './network'

export function recoveryReceiptMatches(receipt: Receipt, contract: Hex, target: {workspace: string; event: string}, record: Recovery) {
  return finalizedCallMatches(receipt, contract, 'recover',
    [target.workspace, target.event, record.from_revision, record.from_version, record.request, record.participant])
}

export function finalizedCallMatches(receipt: Receipt, contract: Hex, method: string, expected: (string | number)[]) {
  const recipient = receipt.recipient ?? receipt.to_address
  if (recipient?.toLowerCase() !== contract.toLowerCase() || receipt.statusName !== 'FINALIZED'
    || receipt.txExecutionResultName !== 'FINISHED_WITH_RETURN' || !isSuccessful(receipt)) return false
  try {
    const decoded = receipt.txDataDecoded
    const studioData = receipt.data?.calldata as {raw?: number[]} | undefined
    const call = decoded && 'callData' in decoded ? decoded.callData
      : studioData?.raw && abi.calldata.decode(Uint8Array.from(studioData.raw))
    const field = (key: string) => call instanceof Map ? call.get(key) : call?.[key]
    const args = field('args')
    return field('') === method && Array.isArray(args) && args.length === expected.length
      && expected.every((value, i) => args[i] === value || typeof value === 'number' && typeof args[i] === 'bigint' && args[i] === BigInt(value))
  } catch {return false}
}
