import { useEffect, useRef, useState } from 'react'
import type { FeePreset } from '@genlayer/transaction-kit'
import { parseGasCeiling, type Approval, type FeeReview } from './fee-approval'

export type ReviewRequest = {
  label: string
  network: string
  account: string
  address?: string
  summary?: string
  estimate: (preset: FeePreset) => Promise<FeeReview>
  finish: (approval: Approval | null) => void
}

export function FeeReviewDialog({request}: {request: ReviewRequest}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [preset, setPreset] = useState<FeePreset>('standard')
  const [ceiling, setCeiling] = useState('')
  const [review, setReview] = useState<FeeReview | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    let canceled = false
    let timer: number
    void request.estimate(preset).then(result => {
      if (canceled) return
      setReview(result)
      timer = window.setTimeout(() => {
        setReview(null)
        setError('The fee quote expired. Get a new quote to continue.')
      }, Math.max(0, result.expiresAt - Date.now()))
    }).catch(reason => {if (!canceled) setError(reason instanceof Error ? reason.message : String(reason))})
    return () => {canceled = true; window.clearTimeout(timer)}
  }, [request, preset, retry])

  const quote = review?.quote
  const cancel = () => request.finish(null)
  return <dialog className="fee-dialog drawer" ref={dialog} aria-labelledby="fee-title" onCancel={event => {event.preventDefault(); cancel()}}>
    <div className="drawer-head"><h2 id="fee-title">Review transaction</h2><button type="button" aria-label="Close fee review" autoFocus onClick={cancel}>×</button></div>
    <p><strong>{request.label}</strong> · {request.network}</p>
    {request.summary && <p>{request.summary}</p>}
    <dl className="fee-details">
      <dt>Wallet</dt><dd>{request.account}</dd>
      <dt>Target</dt><dd>{request.address ?? 'New ShiftQuorum contract'}</dd>
    </dl>
    <form onSubmit={event => {
      event.preventDefault()
      if (!review || review.preset !== preset || Date.now() >= review.expiresAt) return
      try {request.finish({review, gasCeiling: parseGasCeiling(ceiling)})} catch (reason) {setError(String((reason as Error).message))}
    }}>
      <label>Appeal funding<select value={preset} onChange={event => {
        setReview(null); setError(''); setPreset(event.target.value as FeePreset)
      }}><option value="low">Low · 1 round</option><option value="standard">Standard · 3 rounds</option><option value="high">High · 5 rounds</option></select></label>
      <label>Wallet gas limit (optional)<input inputMode="numeric" pattern="[1-9][0-9]{0,15}" maxLength={16} value={ceiling} onChange={event => setCeiling(event.target.value)} placeholder="Automatic"/></label>
      <small>The wallet gas limit caps the automatic estimate. Your wallet shows the network gas charge before you sign.</small>
      {quote ? <dl className="fee-details" aria-live="polite">
        <dt>Consensus fee deposit</dt><dd>{quote.feeValue.toLocaleString()} wei</dd>
        <dt>Leader / validator time units</dt><dd>{quote.distribution.leaderTimeunitsAllocation.toLocaleString()} / {quote.distribution.validatorTimeunitsAllocation.toLocaleString()}</dd>
        <dt>Execution budget per round</dt><dd>{quote.distribution.executionBudgetPerRound.toLocaleString()} wei</dd>
        <dt>Time unit price cap</dt><dd>{quote.caps.genPerTimeUnit.toLocaleString()} wei</dd>
        <dt>Storage price cap</dt><dd>{quote.caps.storagePrice.toLocaleString()} wei</dd>
        <dt>Receipt price cap</dt><dd>{quote.caps.receiptPrice.toLocaleString()} wei</dd>
      </dl> : !error && <p role="status">Checking live fees…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={!quote}>Continue to wallet</button>
        {error && !quote && <button type="button" onClick={() => {setError(''); setRetry(value => value + 1)}}>Get new quote</button>}
        <button type="button" onClick={cancel}>Cancel</button>
      </div>
    </form>
  </dialog>
}
