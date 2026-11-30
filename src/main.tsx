import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { broadcastConsensusId, client, connect, explorer, fees, network, read, rpc, signer, succeeded, switchNetwork, transactionKit, validAddress, validHash, wallet, writeFees, type Hex, type Receipt } from './network'
import { clock, eligible, emptyEvent, inputError, minute, newId, splitSkills, type Attempt, type EventInput, type EventMeta, type Person, type Schedule, type Task } from './model'
import { RecoveryWorkspace } from './recovery'
import deployment from './deployment.json'
import studioDemo from './studio-demo.json'
import { allocation, estimateReview, verifyApproval, type Approval } from './fee-approval'
import { FeeReviewDialog, type ReviewRequest } from './fee-review'
import type { FeePreset, PolicyInput, SubmitInput } from '@genlayer/transaction-kit'
import './style.css'

type View = 'My events' | 'Schedule' | 'People' | 'Tasks' | 'Recovery' | 'History'
type Target = {workspace: string; event: string}
type TxHash = Parameters<typeof client.getTransaction>[0]['hash']
type Activity = {broadcastOnly?: boolean; hash: TxHash; label: string; target?: Target; recovery?: string; contract?: Hex}
const views: [View, string][] = [['My events', '◫'], ['Schedule', '▤'], ['People', '♧'], ['Tasks', '≡'], ['Recovery', '⇄'], ['History', '↶']]
const idPattern = /^[a-z0-9_-]{1,40}$/
const stored = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback } catch { return fallback } }
const configuredAddress = import.meta.env.VITE_SHIFTQUORUM_CONTRACT ?? ''
const address = validAddress(configuredAddress) ? configuredAddress : !network.supportsRecovery && validAddress(deployment.contract) ? deployment.contract : network.simulation ? studioDemo.contract as Hex : null
const query = new URLSearchParams(location.search)
const demo = network.supportsRecovery ? {workspace: import.meta.env.VITE_SHIFTQUORUM_DEMO_WORKSPACE ?? (network.simulation ? studioDemo.workspace : ''), event: import.meta.env.VITE_SHIFTQUORUM_DEMO_EVENT ?? (network.simulation ? studioDemo.event : '')}
  : {workspace: deployment.demoWorkspace, event: deployment.demoEvent}
const mayDeploy = import.meta.env.DEV && network.supportsRecovery && query.has('deploy')
const storageScope = network.supportsRecovery ? `.${network.simulation ? 'studio' : 'phase3'}` : ''
const activityKey = `sq.activity${storageScope}`
const eventsKey = `sq.events${storageScope}`
const contractKey = `sq.local-contract${storageScope}`
const receiptsKey = `sq.recovery-receipts${storageScope}`
const recoveryKey = (contract: Hex, target: Target, request: string) => `${contract.toLowerCase()}/${target.workspace}/${target.event}/${request}`
const querySafeEvent = () => new URLSearchParams(location.search).get('event')
const initialTarget = () => {
  const workspace = query.get('workspace') ?? demo.workspace
  const event = query.get('event') ?? demo.event
  return idPattern.test(workspace) && idPattern.test(event) ? {workspace, event} : null
}

function Board({event, schedule, uncovered, onTask}: {event: EventInput; schedule: Schedule | null; uncovered: string[]; onTask: (task: Task) => void}) {
  const uncoveredTasks = event.tasks.filter(task => uncovered.includes(task.id))
  const assigned = (task: Task, participant: string) => !uncovered.includes(task.id) && schedule?.assignments[task.id] === participant
  const workload = (person: Person) => (schedule?.workload[person.id] ?? 0) - uncoveredTasks
    .filter(task => schedule?.assignments[task.id] === person.id)
    .reduce((sum, task) => sum + task.end - task.start, 0)
  const first = event.tasks.length ? Math.floor(Math.min(...event.tasks.map(task => task.start)) / 60) * 60 : 540
  const end = Math.min(1440, Math.max(first + 180, ...event.tasks.map(task => Math.ceil(task.end / 60) * 60)))
  const hours = Array.from({length: Math.ceil((end - first) / 60)}, (_, index) => first + index * 60)
  const offset = (time: number) => (time - first) / (end - first) * 100
  if (!event.people.length) return <div className="empty"><h3>Make room for your team</h3><p>Add people and their availability to start planning.</p></div>
  return <>{!!uncoveredTasks.length && <section className="board-uncovered" aria-label="Uncovered shifts">
    <h3>Uncovered shifts</h3>
    {uncoveredTasks.map(task => <button key={task.id} onClick={() => onTask(task)}>
      {task.title} · {clock(task.start)}–{clock(task.end)}
    </button>)}
  </section>}<div className="board-scroll"><div className="board">
    <div className="lane"><div className="lane-name column-name">Participant</div><div className="timebar">{hours.map(hour => <span key={hour} style={{left: offset(hour) + '%'}}>{clock(hour)}</span>)}</div></div>
    {event.people.map((person, index) => <div className="lane" key={person.id}>
      <div className="lane-name"><span className={'avatar tone-' + index % 4}>{person.alias.slice(0, 2).toUpperCase()}</span><div><strong>{person.alias}</strong><small>{schedule ? `${workload(person)} / ${person.limit} min` : `Up to ${person.limit} min`}</small></div></div>
      <div className="track" style={{backgroundSize: `calc(100% / ${hours.length}) 100%`}}>
        {event.tasks.filter(task => assigned(task, person.id)).map(task => <button key={task.id} className={'task-block tone-' + index % 4} style={{left: offset(task.start) + '%', width: offset(task.end) - offset(task.start) + '%'}} onClick={() => onTask(task)} title={task.title}><strong>{task.title}</strong><small>{clock(task.start)}–{clock(task.end)}</small></button>)}
      </div>
    </div>)}
  </div></div>
  <div className="agenda">
    {event.people.map((person, index) => {
      const slots = event.tasks.filter(task => assigned(task, person.id)).sort((a, b) => a.start - b.start)
      return <section className="agenda-lane" key={person.id} aria-label={person.alias}>
        <div className="agenda-person"><span className={'avatar tone-' + index % 4}>{person.alias.slice(0, 2).toUpperCase()}</span>
          <div><strong>{person.alias}</strong><small>{schedule ? `${workload(person)} / ${person.limit} min` : `Up to ${person.limit} min`}</small></div>
        </div>
        {slots.map(task => <button className={'agenda-slot tone-' + index % 4} key={task.id} onClick={() => onTask(task)}>
          <strong>{task.title}</strong><small>{clock(task.start)}–{clock(task.end)}</small>
        </button>)}
        {!slots.length && <small className="agenda-empty">No assigned tasks</small>}
      </section>
    })}
  </div></>
}

function Panel({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  return <div className="overlay" onClick={close}><section role="dialog" aria-modal="true" aria-label={title} className="drawer" onClick={event => event.stopPropagation()} onKeyDown={event => {if (event.key === 'Escape') close()}}><div className="drawer-head"><h2>{title}</h2><button aria-label="Close" autoFocus onClick={close}>×</button></div>{children}</section></div>
}

function PersonEditor({person, save, remove}: {person: Person; save: (person: Person) => void; remove?: () => void}) {
  const [alias, setAlias] = useState(person.alias)
  const [skills, setSkills] = useState(person.skills.join(', '))
  const [availability, setAvailability] = useState(person.availability.map(([a, b]) => [clock(a), clock(b)]))
  const [limit, setLimit] = useState(person.limit)
  const [preference, setPreference] = useState(person.preference)
  function submit(event: FormEvent) {
    event.preventDefault()
    save({...person, alias: alias.trim(), skills: splitSkills(skills), availability: availability.map(([a, b]) => [minute(a), minute(b)]), limit, preference})
  }
  return <form onSubmit={submit}>
    <label>Alias<input required maxLength={40} value={alias} onChange={e => setAlias(e.target.value)} placeholder="e.g. Cedar"/></label>
    <label>Skills<input value={skills} onChange={e => setSkills(e.target.value)} placeholder="welcome, setup"/></label>
    <label>Workload limit in minutes<input type="number" required min={1} max={1440} value={limit} onChange={e => setLimit(Number(e.target.value))}/></label>
    <fieldset><legend>Availability · HH:MM</legend>{availability.map(([a, b], index) => <div className="interval" key={index}>
      {[a, b].map((value, part) => <input aria-label={part === 0 ? 'Start' : 'End'} key={part} value={value} onChange={e => setAvailability(rows => rows.map((row, i) => i === index ? row.map((v, j) => j === part ? e.target.value : v) : row))} required/>)}
      <button type="button" aria-label="Remove availability interval" onClick={() => setAvailability(rows => rows.filter((_, i) => i !== index))}>×</button>
    </div>)}
    <button type="button" disabled={availability.length >= 8} onClick={() => setAvailability(rows => [...rows, ['09:00','12:00']])}>Add interval</button></fieldset>
    <label>Scheduling preference<textarea maxLength={240} value={preference} onChange={e => setPreference(e.target.value)} placeholder="I enjoy greeting visitors."/></label>
    <div className="actions"><button className="primary">Save participant</button>{remove && <button type="button" onClick={remove}>Remove participant</button>}</div>
  </form>
}
function TaskEditor({task, save, remove}: {task: Task; save: (task: Task) => void; remove?: () => void}) {
  const [title, setTitle] = useState(task.title)
  const [skills, setSkills] = useState(task.skills.join(', '))
  const [start, setStart] = useState(clock(task.start))
  const [end, setEnd] = useState(clock(task.end))
  return <form onSubmit={e => {e.preventDefault(); save({...task, title: title.trim(), skills: splitSkills(skills), start: minute(start), end: minute(end)})}}>
    <label>Task title<input required maxLength={80} value={title} onChange={e => setTitle(e.target.value)}/></label>
    <label>Required skills<input value={skills} onChange={e => setSkills(e.target.value)} placeholder="setup, welcome"/></label>
    <div className="interval"><label>Start · HH:MM<input required value={start} onChange={e => setStart(e.target.value)}/></label><label>End · HH:MM<input required value={end} onChange={e => setEnd(e.target.value)}/></label></div>
    <div className="actions"><button className="primary">Save task</button>{remove && <button type="button" onClick={remove}>Remove task</button>}</div>
  </form>
}

function App() {
  const [view, setView] = useState<View>(() => network.supportsRecovery && (idPattern.test(query.get('recovery') ?? '') || (network.simulation && !query.has('event'))) ? 'Recovery' : 'Schedule')
  const [account, setAccount] = useState<Hex | null>(null)
  const [activity, setActivity] = useState<Activity | null>(() => stored(activityKey, null))
  const [target, setTarget] = useState<Target | null>(initialTarget)
  const [contract, setContract] = useState<Hex | null>(() => address || (mayDeploy ? stored(contractKey, null) : null))
  const [events, setEvents] = useState<(Target & {title: string})[]>(() => stored(eventsKey, []))
  const [recoveryReceipts, setRecoveryReceipts] = useState<Record<string, Hex>>(() => stored(receiptsKey, {}))
  const [meta, setMeta] = useState<EventMeta | null>(null)
  const [current, setCurrent] = useState<EventInput | null>(null)
  const [draft, setDraft] = useState<EventInput | null>(null)
  const [owner, setOwner] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [published, setPublished] = useState<{schedule: Schedule; event: EventInput} | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [resolution, setResolution] = useState('')
  const [evmReverted, setEvmReverted] = useState(false)
  const [state, setState] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const walletEpoch = useRef(0)
  const [feeReview, setFeeReview] = useState<ReviewRequest | null>(null)
  const transactionContext = useRef('')
  const activeContext = JSON.stringify([account, contract, target?.workspace, target?.event, meta?.revision, meta?.version, draft])
  transactionContext.current = activeContext
  const [reload, refresh] = useState(0)
  const [loading, setLoading] = useState(!!target)
  const [modal, setModal] = useState<'event' | 'open' | 'technical' | null>(null)
  const [person, setPerson] = useState<Person | null>(null)
  const [task, setTask] = useState<Task | null>(null)
  const [details, setDetails] = useState<Task | null>(null)
  const [openId, setOpenId] = useState('')
  const [openEvent, setOpenEvent] = useState('')
  const canEdit = !!(account && ((owner && owner.toLowerCase() === account.toLowerCase()) || (target && draft && !meta && target.workspace === account.toLowerCase().slice(2))))
  const version = selected ?? meta?.version ?? 0
  const live = draft ?? current
  const stale = published && meta && published.schedule.revision < meta.revision
  const active = activity !== null && !evmReverted && (!receipt || !['FINALIZED','CANCELED'].includes(receipt.statusName ?? ''))
  const conflicts = live?.tasks.filter(slot => !live.people.some(member => eligible(member, slot))) ?? []
  const close = () => {setModal(null); setPerson(null); setTask(null); setDetails(null); setError('')}

  useEffect(() => {
    const provider = wallet() as (ReturnType<typeof wallet> & {on?: (key: string, fn: (...args: unknown[]) => void) => void; removeListener?: (key: string, fn: (...args: unknown[]) => void) => void})
    if (!provider) return
    const changed = (value: unknown) => {
      walletEpoch.current++
      setAccount(Array.isArray(value) && validAddress(value[0] || '') ? value[0] : null)
    }
    const chain = () => {walletEpoch.current++; setState('Wallet network changed.')}
    void provider.request({method:'eth_accounts'}).then(changed).catch(() => {})
    provider.on?.('accountsChanged', changed); provider.on?.('chainChanged', chain)
    return () => {provider.removeListener?.('accountsChanged', changed); provider.removeListener?.('chainChanged', chain)}
  }, [])

  useEffect(() => {
    if (!target || !contract) return
    let canceled = false
    setLoading(true)
    void (async () => {
      const params = [target.workspace, target.event]
      const [nextMeta, nextOwner] = await Promise.all([read<EventMeta>(contract, 'event', params), account ? read<string>(contract, 'owner', [target.workspace], false) : null])
      if (canceled) return
      setMeta(nextMeta); setOwner(nextOwner)
      const [next, last] = nextMeta ? await Promise.all([
        read<EventInput>(contract, 'inputs_at', [...params, nextMeta.revision]),
        nextMeta.last ? read<Attempt>(contract, 'attempt', [...params, nextMeta.last]) : null,
      ]) : [null, null]
      if (canceled) return
      setCurrent(next); setAttempt(last)
      if (next) setEvents(previous => {
        const updated = [...previous.filter(item => item.workspace !== target.workspace || item.event !== target.event), {...target, title: next.title}]
        localStorage.setItem(eventsKey, JSON.stringify(updated))
        return updated
      })
    })().catch(reason => {if (!canceled) setError(String(reason.message ?? reason))}).finally(() => {if (!canceled) setLoading(false)})
    return () => {canceled = true}
  }, [account, contract, reload, target])

  useEffect(() => {
    setPublished(null)
    if (!target || !contract || !version) return
    let canceled = false
    void (async () => {
      const params = [target.workspace, target.event]
      const schedule = await read<Schedule>(contract, 'schedule_at', [...params, version])
      const event = schedule && await read<EventInput>(contract, 'inputs_at', [...params, schedule.revision])
      if (!canceled && schedule && event) setPublished({schedule, event})
    })().catch(reason => {if (!canceled) setError(String(reason.message ?? reason))})
    return () => {canceled = true}
  }, [contract, reload, target, version])

  useEffect(() => {
    if (!activity) return
    let canceled = false
    let timer: number
    async function inspect() {
      if (!activity || canceled) return
      try {
        if (activity.broadcastOnly) throw Error('Awaiting the Intelligent Contract transaction ID.')
        const transaction = await client.getTransaction({hash: activity.hash})
        if (canceled) return
        setReceipt(transaction)
        if (transaction.statusName === 'FINALIZED') {
          setState(succeeded(transaction) ? network.simulation ? 'Finalized in Studio simulation.' : 'Finalized on Bradbury.' : 'Finalized without successful contract execution.')
          if (succeeded(transaction)) {
            if (activity.label === 'Deploy contract' && mayDeploy && transaction.recipient && validAddress(transaction.recipient)) {
              setContract(transaction.recipient)
              localStorage.setItem(contractKey, JSON.stringify(transaction.recipient))
            }
            if (activity.recovery && activity.contract && activity.target) {
              const key = recoveryKey(activity.contract, activity.target, activity.recovery)
              setRecoveryReceipts(previous => {
                const next = {...previous, [key]: activity.hash}
                localStorage.setItem(receiptsKey, JSON.stringify(next))
                return next
              })
            }
            if (activity.label === 'Save event' && activity.target?.event === querySafeEvent()) setDraft(null)
            setSelected(null)
            refresh(value => value + 1)
          }
          return
        }
        if (transaction.statusName === 'CANCELED') {setState('Transaction canceled. You can retry.'); return}
        const lifecycle = await client.advanced.getTransactionLifecycle({hash: activity.hash}).catch(() => null)
        if (canceled) return
        setResolution(lifecycle?.resolutionAction ?? '')
        setState(transaction.statusName === 'ACCEPTED' ? 'Provisionally accepted on GenLayer.' : `GenLayer consensus · ${(transaction.statusName ?? 'pending').replaceAll('_', ' ').toLowerCase()}`)
      } catch {
        const evm = await rpc<Parameters<typeof broadcastConsensusId>[1] | null>('eth_getTransactionReceipt', [activity.hash]).catch(() => null)
        if (canceled) return
        if (evm?.status === '0x0') {
          setEvmReverted(true)
          setState('EVM transaction reverted before GenLayer admission.')
          return
        }
        if (activity.broadcastOnly && evm) {
          const txId = await broadcastConsensusId(activity.hash, evm, client.chain.consensusMainContract?.address).catch(() => null)
          if (canceled) return
          if (txId) {
            const next = {...activity, hash: txId, broadcastOnly: false}
            try {localStorage.setItem(activityKey, JSON.stringify(next))} catch {setError('The browser could not save the GenLayer receipt ID.')}
            setActivity(next)
            return
          }
        }
        setState(evm
          ? activity.broadcastOnly ? 'EVM inclusion confirmed. Verify the GenLayer transaction ID in the explorer before retrying.' : 'EVM inclusion confirmed. Waiting for GenLayer status.'
          : 'Submitted. Waiting for network receipt.')
      }
      timer = window.setTimeout(inspect, 5000)
    }
    void inspect()
    return () => {canceled = true; window.clearTimeout(timer)}
  }, [activity])

  async function run(action: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true); setError('')
    try {await action()} catch (reason) {
      setState(previous => previous.startsWith('Awaiting') || previous.startsWith('Checking ') ? '' : previous)
      const value = reason as {code?: number; message?: string}
      setError(value.code === 4001 ? 'Wallet request canceled.' : value.message ?? String(reason))
    } finally {running.current = false; setBusy(false)}
  }
  function track(hash: Hex, label: string, recovery?: string, broadcastOnly = false) {
    if (!validHash(hash)) throw Error('The network returned an invalid transaction ID.')
    const next = {hash: hash as TxHash, label, target: target ?? undefined, recovery, contract: contract ?? undefined, broadcastOnly}
    try {localStorage.setItem(activityKey, JSON.stringify(next))} catch {setError('Transaction was sent, but the browser could not save its receipt ID.')}
    setReceipt(null); setResolution(''); setEvmReverted(false); setActivity(next); setState(`Submitted to ${network.label}.`)
  }
  async function approveTransaction(label: string, tx: SubmitInput, recovery?: string) {
    if (!account || active) throw Error('Connect your wallet and wait for any pending transaction.')
    const epoch = walletEpoch.current
    const assertContext = () => {
      if (walletEpoch.current !== epoch || transactionContext.current !== activeContext) {
        throw Error('The wallet or transaction context changed. Review a new quote.')
      }
    }
    let approved: Approval | null = null
    let broadcast: TxHash | null = null
    let overrides: PolicyInput['overrides'] = allocation
    const kit = await transactionKit(account, () => setState('Awaiting wallet confirmation.'), async envelope => {
      if (!approved) throw Error('Review and approve the transaction first.')
      assertContext()
      const latest = await estimateReview(kit, tx, approved.review.preset, overrides, client.chain.defaultConsensusMaxRotations)
      assertContext()
      verifyApproval(approved, latest, envelope)
    }, hash => {
      broadcast = hash
      track(hash, label, recovery, !network.simulation)
    })

    if (tx.kind === 'write') {
      setState('Checking execution budget.')
      const signed = await signer(account, () => {})
      const simulated = await writeFees(signed, tx.address, tx.method, tx.args as (string | number)[])
      const {distribution, messageAllocations} = simulated
      if (messageAllocations?.length || distribution.totalMessageFees !== 0n) throw Error('This transaction requires unsupported outgoing message fees.')
      overrides = {
        leaderTimeunitsAllocation: distribution.leaderTimeunitsAllocation >= allocation.leaderTimeunitsAllocation ? distribution.leaderTimeunitsAllocation : allocation.leaderTimeunitsAllocation,
        validatorTimeunitsAllocation: distribution.validatorTimeunitsAllocation >= allocation.validatorTimeunitsAllocation ? distribution.validatorTimeunitsAllocation : allocation.validatorTimeunitsAllocation,
        executionBudgetPerRound: distribution.executionBudgetPerRound,
      }
    }

    assertContext()
    setState('')
    const volunteer = tx.kind === 'write' && tx.method === 'recover'
      ? published?.event.people.find(person => person.id === tx.args?.[5])
      : undefined
    approved = await new Promise<Approval | null>(finish => setFeeReview({
      label, network: network.label, account, address: tx.kind === 'write' ? tx.address : undefined,
      summary: volunteer ? `Record ${volunteer.alias}’s withdrawal from schedule V${meta?.version}.` : undefined,
      estimate: (preset: FeePreset) => {assertContext(); return estimateReview(kit, tx, preset, overrides, client.chain.defaultConsensusMaxRotations)},
      finish,
    }))
    setFeeReview(null)
    if (!approved) {setState(''); return}
    assertContext()
    if (Date.now() >= approved.review.expiresAt) throw Error('The fee quote expired. Review a new quote.')
    setState('Checking approved fees and wallet.')
    try {
      const {genlayerTxId} = await kit.submit(approved.review.quote, tx)
      track(genlayerTxId, label, recovery)
    } catch (reason) {
      if (!broadcast) throw reason
      if (!network.simulation) setError('The SDK could not confirm the GenLayer transaction ID. Check the broadcast receipt before retrying.')
    }
  }
  async function write(label: string, method: string, args: (string | number)[], recovery?: string) {
    if (!contract || !account || active) throw Error('Connect a wallet to the deployed workspace and wait for any pending transaction.')
    if (network.supportsRecovery) {
      await approveTransaction(label, {kind: 'write', address: contract, method, args: [...args]}, recovery)
      return
    }
    setState(`Checking ${network.label} and live fees.`)
    const signed = await signer(account, () => setState('Awaiting wallet confirmation.'))
    track(await signed.writeContract({address: contract, functionName: method, args, fees: await fees()}), label, recovery)
  }
  function load(next: Target) {
    setTarget(next); setCurrent(null); setDraft(null); setMeta(null); setOwner(null); setAttempt(null); setSelected(null); setView('Schedule')
    const url = new URL(location.href)
    url.searchParams.set('workspace', next.workspace); url.searchParams.set('event', next.event)
    url.searchParams.delete('recovery'); url.searchParams.delete('tx')
    history.replaceState(null, '', url)
  }
  function savePerson(value: Person) {
    if (!live) return
    const updated = {...live, people: live.people.some(item => item.id === value.id) ? live.people.map(item => item.id === value.id ? value : item) : [...live.people, value]}
    const issue = inputError(updated)
    if (issue) setError(issue)
    else {setDraft(updated); close()}
  }
  function saveTask(value: Task) {
    if (!live) return
    const updated = {...live, tasks: live.tasks.some(item => item.id === value.id) ? live.tasks.map(item => item.id === value.id ? value : item) : [...live.tasks, value]}
    const issue = inputError(updated)
    if (issue) setError(issue)
    else {setDraft(updated); close()}
  }
  const boardEvent = published?.event ?? live
  const isDemo = !!target && target.workspace === demo.workspace && target.event === demo.event
  const demoTransactions: Record<string, string> = network.supportsRecovery ? {} : deployment.demoTransactions
  const scheduleTx = isDemo && published ? demoTransactions[String(version)] : undefined
  const inEvent = view !== 'My events'
  const certifiedConflict = attempt?.status === 'infeasible' && attempt.revision === meta?.revision ? attempt : null
  const noFit = attempt?.status === 'no_fit' && attempt.revision === meta?.revision ? attempt : null
  const uncovered = noFit?.version === version ? noFit.uncovered : []
  const studioReviewer = network.simulation && isDemo && target?.workspace === studioDemo.workspace && target.event === studioDemo.event
  const accessHint = !account ? (inEvent && target ? 'Connect a wallet to create an event. Only this event’s owner can edit it or generate schedules.' : 'Connect a wallet to create an event.') : inEvent && target && owner && !canEdit ? 'Only this event’s owner can edit it or generate schedules. You can create your own event.' : ''
  const conflictTx = isDemo && attempt?.status === 'infeasible' ? demoTransactions.conflict : undefined

  return <div className="layout">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="ShiftQuorum home"><img src="/brand/logo.svg" alt=""/><strong>ShiftQuorum</strong></a>
      <div className="side-label">Workspace</div>
      <nav aria-label="Workspace">{views.filter(([name]) => name !== 'Recovery' || network.supportsRecovery).map(([name, icon]) => <button key={name} className={view === name ? 'nav-active' : ''} onClick={() => setView(name)} aria-current={view === name ? 'page' : undefined}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
      <div className="sidebar-end"><span className="network-dot"/> {network.label}</div>
    </aside>
    <main><header className="topbar"><span><strong>Workspace</strong><span className="crumb"> / {view}</span></span><div className="actions">
      {account && <button onClick={() => void run(switchNetwork)}>Network</button>}
      <button onClick={() => void run(async () => setAccount(await connect()))}>{account ? account.slice(0, 6) + '…' + account.slice(-4) : 'Connect wallet'}</button>
    </div></header>
    <div className="content">
      <section className="intro"><div>
        <h1>{inEvent ? live?.title || (isDemo ? 'Public demo workspace' : 'ShiftQuorum') : 'My events'}</h1>
        {inEvent && isDemo && live && <p className="workspace-label">Public demo workspace</p>}
        {inEvent && live && <p>{live.date} · {live.zone}</p>}
        {view !== 'Recovery' && <p className="intro-description">ShiftQuorum uses AI to propose shifts around availability, skills, and preferences. GenLayer validators independently review each schedule before it is finalized.</p>}
        {accessHint && view !== 'Recovery' && <p id="workspace-access">{accessHint}</p>}
      </div><div className="actions"><button onClick={() => setModal('open')}>Open event</button>{view !== 'Recovery' && <button className="primary" disabled={!account || !contract || active} aria-describedby={accessHint ? 'workspace-access' : undefined} onClick={() => void run(async () => {
        const own = account!.toLowerCase().slice(2)
        if (!await read<string>(contract!, 'owner', [own], false)) {await write('Create workspace', 'create_workspace', [own]); return}
        load({workspace: own, event: newId()}); setDraft(emptyEvent()); setModal('event')
      })}>+ New event</button>}</div></section>

      {studioReviewer && <section className="surface milestone-intro" aria-labelledby="milestone-title">
        <div><h2 id="milestone-title">Milestone V1</h2>
          <p>When a volunteer withdraws, ShiftQuorum replaces up to two shifts while protecting every other assignment. GenLayer validators weigh volunteer preferences when multiple repairs fit. If no repair fits, the board marks the uncovered shifts.</p>
        </div>
        <nav className="actions" aria-label="Reviewer scenarios">
          <a href="/?recovery=maple-left">Successful Recovery</a>
          <a href="/?recovery=reed-left">No Feasible Recovery</a>
        </nav>
      </section>}
      {network.simulation && <div className="notice"><strong>Hosted Studio simulation.</strong> These receipts show simulated consensus. Public-testnet verification is pending access to a supported Intelligent Contract RPC.</div>}
      {!contract && <div className="notice">The {network.label} contract address is awaiting configuration. Published events will be available here after deployment.</div>}
      {mayDeploy && !contract && <button disabled={!account || busy || active} onClick={() => void run(async () => {
        const {default: code} = await import('../contracts/shiftquorum.py?raw')
        await approveTransaction('Deploy contract', {kind: 'deploy', code, args: []})
      })}>Deploy ShiftQuorum contract</button>}
      {mayDeploy && contract && <div className="notice activity"><span>Contract <a href={explorer + '/address/' + contract}>{contract}</a></span>
        {canEdit && target && !active && <button onClick={() => void run(async () => {
          const {default: fixture} = await import('../fixtures/community-repair.json')
          setDraft(fixture as EventInput)
        })}>Load scheduling fixture</button>}
      </div>}
      {error && !modal && !person && !task && <div className="notice activity"><p className="error" role="alert">{error}</p>
        {target && contract && <button onClick={() => {setError(''); refresh(value => value + 1)}}>Refresh event reads</button>}
      </div>}
      {(state || activity) && <div className="notice activity" aria-live="polite"><span><strong>{activity?.label}</strong> {state} {activity && <a href={(activity.broadcastOnly ? 'https://scan.testnet-chain.genlayer.com' : explorer) + '/tx/' + activity.hash} target="_blank" rel="noreferrer">View transaction ↗</a>}</span><div className="actions">
        {activity && resolution === 'Finalize' && receipt?.statusName !== 'FINALIZED' && <button disabled={!account || busy} onClick={() => void run(async () => {
          const signed = await signer(account!, () => setState('Awaiting wallet confirmation for finalization.'))
          const hash = await signed.finalizeTransaction({txId: activity.hash})
          setState('Finalization submitted.'); setResolution(''); localStorage.setItem('sq.finalization', hash)
        })}>Finalize transaction</button>}
        {activity && (receipt?.statusName === 'FINALIZED' || receipt?.statusName === 'CANCELED' || evmReverted) && <button onClick={() => {setActivity(null); setState(''); localStorage.removeItem(activityKey)}}>Dismiss</button>}
      </div></div>}
      {inEvent && draft && target && <div className="notice activity"><span><strong>Unsaved changes</strong> · Save inputs before generating.</span><div className="actions"><button disabled={active || busy} onClick={() => {setDraft(null); setError('')}}>Discard</button><button className="primary" disabled={!canEdit || busy || active} onClick={() => void run(async () => {
        const problem = inputError(draft)
        if (problem) throw Error(problem)
        await write('Save event', 'save_event', [target.workspace, target.event, meta?.revision ?? 0, JSON.stringify(draft)])
      })}>Save event</button></div></div>}
      {inEvent && certifiedConflict && <div className="notice warning">
        <strong>Certified scheduling conflict.</strong> No eligible participant for {current?.tasks.find(item => item.id === certifiedConflict.task)?.title ?? certifiedConflict.task} in input revision {certifiedConflict.revision}.{' '}
        {meta?.version ? `Schedule V${meta.version} remains finalized for earlier inputs. It does not resolve this conflict.` : 'No schedule was published.'}
      </div>}
      {inEvent && noFit && <div className="notice warning recovery-alert" role="status"><span><strong>Schedule V{noFit.version} is stale.</strong>{' '}
        {noFit.uncovered.map(id => current?.tasks.find(task => task.id === id)?.title ?? id).join(', ')} still needs coverage.</span>
        {view !== 'Recovery' && <button onClick={() => setView('Recovery')}>Review withdrawal</button>}
      </div>}
      {inEvent && draft && !!conflicts.length && <div className="notice warning"><strong>Draft conflict preview.</strong> No eligible participant for {conflicts.map(item => item.title).join(', ')}.</div>}

      {view === 'My events' && <section className="surface"><div className="section-head"><h2>Recent events</h2></div>{events.length ? events.map(item => <button className="event-row" key={item.workspace + item.event} onClick={() => load(item)}><strong>{item.title}</strong><span>Open →</span></button>) : <div className="empty"><h3>Your next event starts here</h3><p>Connect a wallet and create an event, or open a shared schedule.</p></div>}</section>}
      {view === 'Schedule' && <section className="surface">
        <div className="section-head"><div><h2>Schedule board</h2><p>{published ? `Finalized schedule V${version} · Input revision ${published.schedule.revision}${stale ? ' · Based on earlier inputs' : ''}` : version ? 'Loading the finalized assignment snapshot…' : 'Assignments appear after GenLayer finalizes a schedule.'}</p></div>
        <div className="actions">{network.supportsRecovery && !!meta?.version && <button onClick={() => {setSelected(null); setView('Recovery')}}>Recover shifts</button>}{contract && <button onClick={() => setModal('technical')}>Schedule details</button>}{meta && meta.version > 0 && <button onClick={() => navigator.clipboard.writeText(location.href).then(() => setState('Event link copied.')).catch(() => setError('Unable to copy the link.'))}>Copy link</button>}
        <button className="primary" disabled={!contract || !account || !target || !canEdit || !meta || !current?.tasks.length || !!draft || active || busy} aria-describedby={accessHint ? 'workspace-access' : undefined} onClick={() => void run(async () => {
          if (target && meta) await write('Generate schedule', 'generate', [target.workspace, target.event, meta.revision, meta.version, newId()])
        })}>Generate schedule</button></div></div>
        {boardEvent ? <Board event={boardEvent} schedule={published?.schedule ?? null} uncovered={uncovered} onTask={setDetails}/> : <div className="empty calendar-empty"><div className="motif" aria-hidden="true"><i/><i/><i/><i/><i/></div><h3>{target ? (loading && contract ? 'Loading event…' : 'Schedule unavailable') : 'Plan your first event'}</h3><p>{target ? (loading && contract ? 'Reading current event inputs.' : 'Open a finalized event or create one from your workspace.') : 'Bring tasks, availability, and preferences together in one place.'}</p></div>}
      </section>}
      {view === 'Recovery' && (contract && target && meta ? <RecoveryWorkspace key={target.workspace + '/' + target.event} target={target} contract={contract} meta={meta}
        event={published?.event ?? null} schedule={version === meta.version ? published?.schedule ?? null : null} canRecover={canEdit} hasDraft={!!draft} pending={busy || active}
        receiptFor={request => recoveryReceipts[recoveryKey(contract, target, request)] ?? (network.simulation && contract.toLowerCase() === studioDemo.contract.toLowerCase() && target.workspace === studioDemo.workspace && target.event === studioDemo.event ? (studioDemo.receipts as Record<string, Hex>)[request] : undefined)}
        openSchedule={next => {setSelected(next); setView('Schedule')}}
        onRecover={participant => void run(async () => {
          if (!canEdit || draft || published?.schedule.revision !== meta.revision || version !== meta.version) throw Error('Open the current finalized schedule before recovering shifts.')
          const request = newId()
          await write('Recover shifts', 'recover', [target.workspace, target.event, meta.revision, meta.version, request, participant], request)
        })}/> : <section className="surface"><div className="section-head"><h2>Schedule recovery</h2></div><div className="empty"><p>{loading && contract ? 'Loading the finalized event…' : 'Open a finalized event to view or record a recovery.'}</p></div></section>)}
      {(view === 'People' || view === 'Tasks') && <section className="surface"><div className="section-head"><div><h2>{view === 'People' ? 'Participants' : 'Task slots'}</h2><p>{view === 'People' ? 'Aliases, availability, and scheduling preferences.' : 'Choose the times and skills each shift needs.'}</p></div><div className="actions">
      {canEdit && live && <button onClick={() => setModal('event')}>Event details</button>}
      <button className="primary" disabled={!live || !canEdit || active || (view === 'People' ? live.people.length >= 8 : live.tasks.length >= 8)} onClick={() => view === 'People' ? setPerson({id:newId(),alias:'',skills:[],availability:[[540,720]],limit:180,preference:''}) : setTask({id:newId(),title:'',skills:[],start:540,end:600})}>{view === 'People' ? '+ Add person' : '+ Add task'}</button></div></div>
      {view === 'People' && live?.people.map(item => <div className="event-row" key={item.id}><div><strong>{item.alias}</strong><small>{item.skills.join(', ') || 'Any task'} · {item.availability.length ? item.availability.map(([a,b]) => clock(a) + '–' + clock(b)).join(', ') : 'Unavailable'} · {item.limit} min max</small>{item.preference && <small>{item.preference}</small>}</div>{canEdit && <button disabled={active} onClick={() => setPerson(item)}>Edit</button>}</div>)}
      {view === 'Tasks' && live?.tasks.map(item => <div className="event-row" key={item.id}><div><strong>{item.title}</strong><small>{clock(item.start)}–{clock(item.end)} · {item.skills.join(', ') || 'No skills required'}</small></div>{canEdit && <button disabled={active} onClick={() => setTask(item)}>Edit</button>}</div>)}
      {!(view === 'People' ? live?.people.length : live?.tasks.length) && <div className="empty"><p>{live ? `No ${view === 'People' ? 'participants' : 'task slots'} yet.` : 'Create or open an event first.'}</p></div>}
      </section>}
      {view === 'History' && <section className="surface"><div className="section-head"><div><h2>Schedule history</h2><p>Browse immutable finalized assignments.</p></div></div>
        {meta?.version ? Array.from({length: meta.version}, (_, index) => meta.version - index).map(item => <button className="event-row" key={item} onClick={() => {setSelected(item); setView('Schedule')}}><strong>Schedule V{item}</strong><span>{item === meta.version ? 'Latest · Open →' : 'Open →'}</span></button>) : <div className="empty"><p>No finalized schedules yet.</p></div>}
      </section>}
      <footer>ShiftQuorum <span>·</span> Make time work.</footer>
    </div></main>
    {modal === 'technical' && contract && <Panel title="Schedule details" close={close}>
      <p>{network.simulation ? 'Hosted Studio simulation' : `GenLayer ${network.label} testnet`}</p>
      <div className="tech-links">
        <a href={explorer + '/address/' + contract} target="_blank" rel="noreferrer">View Intelligent Contract</a>
        {scheduleTx && <a href={explorer + '/tx/' + scheduleTx} target="_blank" rel="noreferrer">Schedule V{version} transaction</a>}
        {conflictTx && <a href={explorer + '/tx/' + conflictTx} target="_blank" rel="noreferrer">Certified conflict transaction</a>}
      </div>
    </Panel>}
    {modal === 'open' && <Panel title="Open a published event" close={close}><form onSubmit={e => {
      e.preventDefault()
      if (!idPattern.test(openId) || !idPattern.test(openEvent)) {setError('Enter a valid workspace and event ID.'); return}
      load({workspace:openId,event:openEvent}); close()
    }}><label>Workspace ID<input value={openId} onChange={e => setOpenId(e.target.value.trim())} required/></label><label>Event ID<input value={openEvent} onChange={e => setOpenEvent(e.target.value.trim())} required/></label>{error && <p role="alert" className="error">{error}</p>}<button className="primary">Open event</button>{demo.workspace && <button type="button" onClick={() => {load(demo); close()}}>Open public demonstration</button>}</form></Panel>}
    {feeReview && <FeeReviewDialog request={feeReview}/>}
    {modal === 'event' && live && <Panel title="Event details" close={close}><form onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      const next = {...live,title:String(data.get('title')).trim(),date:String(data.get('date')),zone:String(data.get('zone')).trim()}
      const issue = inputError(next)
      if (issue) setError(issue)
      else {setDraft(next); close(); setView('People')}
    }}><label>Event title<input name="title" defaultValue={live.title} maxLength={80} required/></label><label>Date<input name="date" type="date" defaultValue={live.date} required/></label><label>Time zone · fixed UTC offset<input name="zone" defaultValue={live.zone} required/></label><p className="privacy">Event data is public and permanent. Use aliases. Leave out real names, contact details, addresses, health information, and confidential details.</p>{error && <p role="alert" className="error">{error}</p>}<button className="primary">Apply details</button></form></Panel>}
    {person && <Panel title={person.alias ? 'Edit participant' : 'Add participant'} close={close}><p className="privacy">Use aliases and keep personal details and sensitive reasons offchain.</p>{error && <p role="alert" className="error">{error}</p>}<PersonEditor person={person} save={savePerson} remove={live?.people.some(item => item.id === person.id) ? () => {setDraft({...live!, people: live!.people.filter(item => item.id !== person.id)}); close()} : undefined}/></Panel>}
    {task && <Panel title={task.title ? 'Edit task' : 'Add task'} close={close}>{error && <p role="alert" className="error">{error}</p>}<TaskEditor task={task} save={saveTask} remove={live?.tasks.some(item => item.id === task.id) ? () => {setDraft({...live!, tasks: live!.tasks.filter(item => item.id !== task.id)}); close()} : undefined}/></Panel>}
    {details && <Panel title={details.title} close={close}><p>{clock(details.start)}–{clock(details.end)} · {details.end - details.start} minutes</p><p>{uncovered.includes(details.id) ? 'Uncovered · replacement needed' : published?.event.people.find(item => item.id === published.schedule.assignments[details.id])?.alias ?? 'Unassigned'}</p><p>{details.skills.length ? 'Required skills · ' + details.skills.join(', ') : 'No required skills'}</p></Panel>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App/>)
