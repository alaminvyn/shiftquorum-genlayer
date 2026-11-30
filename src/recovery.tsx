import studioDemo from './studio-demo.json'
import { useEffect, useState } from 'react'
import { clock, recoveryRows, recoverySnapshotsMatch, withdrawalOptions, type EventInput, type EventMeta, type Recovery, type RecoveryPage, type Schedule } from './model'
import { client, explorer, network, read, validHash, type Hex } from './network'
import { recoveryReceiptMatches } from './recovery-proof'

type Target = {workspace: string; event: string}
type Props = {
  target: Target; contract: Hex; meta: EventMeta; event: EventInput | null; schedule: Schedule | null;
  canRecover: boolean; hasDraft: boolean; pending: boolean; receiptFor: (request: string) => Hex | undefined;
  onRecover: (participant: string) => void; openSchedule: (version: number) => void;
}

const idPattern = /^[a-z0-9_-]{1,40}$/
const query = new URLSearchParams(location.search)
const requestedRecovery = query.get('recovery') ?? ''
const requestedReceipt = query.get('tx') ?? ''

function recoveryLink(target: Target, record: Recovery, hash?: Hex) {
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set('workspace', target.workspace)
  url.searchParams.set('event', target.event)
  url.searchParams.set('recovery', record.request)
  if (hash) url.searchParams.set('tx', hash)
  return url.toString()
}

function RecoveryDetail({contract, target, record, hash, openSchedule}: {
  contract: Hex; target: Target; record: Recovery; hash?: Hex; openSchedule: Props['openSchedule'];
}) {
  const [source, setSource] = useState<{event: EventInput; schedule: Schedule} | null>(null)
  const [proof, setProof] = useState<'checking' | 'verified' | 'unavailable'>()
  const [error, setError] = useState('')
  const [copy, setCopy] = useState('')
  const [retry, retryVerification] = useState(0)
  useEffect(() => {
    let current = true
    setError('')
    const params = [target.workspace, target.event]
    void Promise.all([
      read<Schedule>(contract, 'schedule_at', [...params, record.from_version]),
      read<EventInput>(contract, 'inputs_at', [...params, record.from_revision]),
      read<EventInput>(contract, 'inputs_at', [...params, record.revision]),
      record.status === 'repaired' ? read<Schedule>(contract, 'schedule_at', [...params, record.version]) : null,
    ]).then(([schedule, event, nextInput, nextSchedule]) => {
      if (current && schedule && event && nextInput && recoverySnapshotsMatch(record, event, schedule, nextInput, nextSchedule)) setSource({schedule, event})
      else if (current) setError('Finalized schedule snapshots could not be matched to this recovery.')
    }).catch(() => {if (current) setError('Finalized schedule snapshots could not be loaded.')})
    if (hash && validHash(hash)) {
      setProof('checking')
      void client.getTransaction({hash}).then(receipt => {
        if (current) setProof(recoveryReceiptMatches(receipt, contract, target, record) ? 'verified' : 'unavailable')
      }).catch(() => {if (current) setProof('unavailable')})
    }
    return () => {current = false}
  }, [contract, target, record, hash, retry])

  const rows = source ? recoveryRows(source.event, source.schedule, record) : []
  const noFit = record.status === 'no_fit'
  const participant = source?.event.people.find(person => person.id === record.participant)?.alias ?? record.participant
  return <article className="recovery-detail" aria-labelledby="recovery-result-title">
    <div className="recovery-detail-top">
      <div><span className={`recovery-status ${noFit ? 'needs-action' : 'success'}`}>{noFit ? 'No feasible repair' : 'Schedule repaired'}</span>
        <h3 id="recovery-result-title">{participant} withdrew</h3>
        <p>Input revision {record.from_revision} → {record.revision} · {record.affected.length} affected {record.affected.length === 1 ? 'shift' : 'shifts'}</p></div>
      <div className="actions recovery-proof">
        <button onClick={() => void navigator.clipboard.writeText(recoveryLink(target, record, proof === 'verified' && source ? hash : undefined)).then(() => setCopy('Link copied')).catch(() => setCopy('Could not copy link'))}>Copy review link</button>
        {proof === 'verified' && source && hash && <a href={`${explorer}/tx/${hash}`} target="_blank" rel="noreferrer">Verified receipt ↗</a>}
        {hash && proof === 'unavailable' && <><span role="status">Receipt could not be matched to this recovery.</span><button onClick={() => retryVerification(value => value + 1)}>Retry receipt</button></>}
        {proof === 'checking' && <span role="status">Checking receipt…</span>}
        {copy && <span role="status">{copy}</span>}
      </div>
    </div>
    <div className="recovery-version">
      <button onClick={() => openSchedule(record.from_version)}>Schedule V{record.from_version}</button>
      <span aria-hidden="true">→</span>
      {noFit ? <strong>No new version</strong> : <button onClick={() => openSchedule(record.version)}>Schedule V{record.version}</button>}
      <p>{noFit ? 'The prior schedule is stale for this revision. Arrange coverage for the uncovered shifts.'
        : record.feasible > 1 ? `GenLayer reviewed preferences across ${record.feasible} feasible options.` : 'One feasible option fit the protected assignments.'}</p>
    </div>
    {error && <div className="actions recovery-read-state"><p role="alert" className="error">{error}</p><button onClick={() => retryVerification(value => value + 1)}>Retry snapshots</button></div>}
    {!source && !error && <p role="status" className="recovery-read-state">Loading the finalized schedule snapshot…</p>}
    {!!rows.length && <table className="recovery-diff">
      <thead><tr><th scope="col">Shift</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
      <tbody>{rows.map(({task, previous, next, affected}) => <tr key={task.id} className={affected ? 'affected' : ''}>
        <th scope="row">{task.title}<small>{clock(task.start)}–{clock(task.end)}</small></th>
        <td>{previous?.alias ?? '—'}</td><td><strong>{next?.alias ?? 'Uncovered'}</strong>
          <small>{affected ? next ? 'Replacement' : 'Action needed' : 'Protected'}</small>
          {affected && !noFit && next?.preference && record.feasible > 1 && <small className="recovery-preference">“{next.preference}”</small>}
        </td>
      </tr>)}</tbody>
    </table>}
  </article>
}

export function RecoveryWorkspace({target, contract, meta, event, schedule, canRecover, hasDraft, pending, receiptFor, onRecover, openSchedule}: Props) {
  const explicitEvent = query.has('workspace') || query.has('event')
  const scopedLink = explicitEvent
    ? query.get('workspace') === target.workspace && query.get('event') === target.event
    : network.simulation && contract.toLowerCase() === studioDemo.contract.toLowerCase()
      && target.workspace === studioDemo.workspace && target.event === studioDemo.event
  const deepLink = idPattern.test(requestedRecovery) && scopedLink ? requestedRecovery : ''
  const [volunteer, setVolunteer] = useState('')
  const [selected, setSelected] = useState(deepLink)
  const [records, setRecords] = useState<Recovery[]>([])
  const [before, setBefore] = useState(0)
  const [requested, setRequested] = useState<Recovery | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [retry, retryHistory] = useState(0)
  const [reading, setReading] = useState(false)
  const [more, setMore] = useState(false)
  const choices = event && schedule ? withdrawalOptions(event, schedule) : []
  const withdrawal = choices.find(({person}) => person.id === volunteer)
  const current = schedule?.revision === meta.revision
  const record = records.find(item => item.request === selected) ?? (requested?.request === selected ? requested : null) ?? (!selected ? records[0] : null)
  const hash = record && (receiptFor(record.request) ?? (record.request === deepLink && validHash(requestedReceipt) ? requestedReceipt : undefined))

  useEffect(() => {
    let current = true
    if (!meta.recoveries && !deepLink) return
    setReading(true)
    setHistoryError('')
    const params = [target.workspace, target.event]
    void Promise.all([
      read<RecoveryPage>(contract, 'recovery_page', [...params, 0]),
      deepLink ? read<Recovery>(contract, 'attempt', [...params, deepLink]) : null,
    ]).then(([page, item]) => {
      if (!current) return
      if (!page) {setHistoryError('Recovery history could not be loaded.'); return}
      setRecords(page.records)
      setBefore(page.before)
      setRequested(item?.kind === 'recovery' ? item : null)
      if (deepLink && item?.kind !== 'recovery') setHistoryError('That recovery is absent from the finalized event history.')
    }).catch(() => {if (current) setHistoryError('Recovery history could not be loaded.')}).finally(() => {if (current) setReading(false)})
    return () => {current = false}
  }, [contract, target, meta.recoveries, deepLink, retry])

  async function loadMore() {
    setMore(true)
    setHistoryError('')
    try {
      const page = await read<RecoveryPage>(contract, 'recovery_page', [target.workspace, target.event, before])
      if (!page) throw Error()
      const known = new Set(records.map(record => record.request))
      setRecords([...records, ...page.records.filter(record => !known.has(record.request))])
      setBefore(page.before)
    } catch {setHistoryError('Earlier recovery records could not be loaded.')} finally {setMore(false)}
  }

  const detail = record && <RecoveryDetail key={record.request} contract={contract} target={target} record={record} hash={hash || undefined} openSchedule={openSchedule}/>
  return <section className="surface recovery-workspace" aria-labelledby="recovery-title">
    <div className="section-head"><div><h2 id="recovery-title">Schedule recovery</h2><p>Replace a withdrawn volunteer while protecting the rest of the schedule.</p></div>
    </div>
    {!canRecover && detail}
    <div className={canRecover ? 'recovery-layout' : 'recovery-layout recovery-layout-public'}>
      {canRecover && <div className="recovery-control">
        <h3>Record a withdrawal</h3>
        {current && !hasDraft && !!choices.length ? <form onSubmit={e => {e.preventDefault(); if (withdrawal && withdrawal.tasks.length <= 2) onRecover(volunteer)}}>
          <label htmlFor="withdrawn-volunteer">Volunteer</label>
          <select id="withdrawn-volunteer" value={volunteer} disabled={pending} onChange={e => setVolunteer(e.target.value)}>
            <option value="">Select an assigned volunteer</option>
            {choices.map(({person, tasks}) => <option key={person.id} value={person.id} disabled={tasks.length > 2}>{person.alias} · {tasks.length} {tasks.length === 1 ? 'shift' : 'shifts'}</option>)}
          </select>
          {withdrawal && <div className="recovery-preview"><p>Affected shifts</p><ul>{withdrawal.tasks.map(task => <li key={task.id}>{task.title}<small>{clock(task.start)}–{clock(task.end)}</small></li>)}</ul></div>}
          <p>Up to two shifts can be recovered at once. The withdrawal becomes part of the public event history.</p>
          <button className="primary" disabled={!withdrawal || pending}>Record and recover</button>
        </form> : <p>{hasDraft ? 'Save or discard your draft before recovering the current schedule.' : 'A current finalized schedule is required to record a withdrawal.'}</p>}
      </div>}
      <div className="recovery-history"><h3>Recovery history</h3>
        {historyError && <div className="actions"><p role="alert" className="error">{historyError}</p><button onClick={() => retryHistory(value => value + 1)}>Retry history</button></div>}
        {reading && <p role="status">Loading finalized recoveries…</p>}
        {!reading && !records.length && !requested && !historyError && <p>No finalized recoveries yet.</p>}
        {!!records.length && <div className="recovery-history-list">{records.map(item => <button key={item.request} aria-pressed={record?.request === item.request} onClick={() => setSelected(item.request)}>
          <strong>{item.status === 'repaired' ? `V${item.from_version} → V${item.version}` : `V${item.from_version} · No fit`}</strong><small>Recovery {item.number} · {item.affected.length} {item.affected.length === 1 ? 'shift' : 'shifts'}</small>
        </button>)}</div>}
        {!!before && <button disabled={more} onClick={() => void loadMore()}>{more ? 'Loading…' : 'Load earlier'}</button>}
      </div>
    </div>
    {canRecover && detail}
  </section>
}
