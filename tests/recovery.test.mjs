import assert from 'node:assert/strict'
import test from 'node:test'
import { abi } from 'genlayer-js'
import fixture from '../fixtures/recovery.json' with {type: 'json'}
import { recoveryRows, recoverySnapshotsMatch, withdrawalOptions } from '../src/model.ts'
import { recoveryReceiptMatches } from '../src/recovery-proof.ts'

const address = '0x58B9F0B2752DbffbF8829d72806bB39D4991c0f8'
const initial = {revision: 1, assignments: {welcome: 'maple', runner: 'maple', bench: 'reed', inventory: 'cedar'}, workload: {}, request: 'initial'}
const record = {kind: 'recovery', status: 'repaired', request: 'maple-left', number: 1, revision: 2, from_revision: 1,
  version: 2, from_version: 1, participant: 'maple', affected: ['runner', 'welcome'], uncovered: [], replacements: {runner: 'ash', welcome: 'oak'}, feasible: 2}
const result = {revision: 2, predecessor: 1, request: record.request, workload: {}, assignments: {...initial.assignments, ...record.replacements}}
const unavailable = (event, participant) => ({...event, people: event.people.map(person => person.id === participant ? {...person, availability: []} : person)})

test('the withdrawal review identifies affected assignments and stops on a changed protected assignment', () => {
  const options = withdrawalOptions(fixture, initial)
  assert.deepEqual(options.find(({person}) => person.id === 'maple').tasks.map(task => task.id), ['welcome', 'runner'])
  const input = unavailable(fixture, 'maple')
  assert.equal(recoverySnapshotsMatch(record, fixture, initial, input, result), true)
  const tampered = {...result, assignments: {...result.assignments, inventory: 'willow'}}
  assert.equal(recoverySnapshotsMatch(record, fixture, initial, input, tampered), false)
  assert.equal(recoverySnapshotsMatch(record, fixture, initial, fixture, result), false)
  assert.equal(recoverySnapshotsMatch(record, fixture, initial, unavailable(input, 'reed'), result), false)
  assert.equal(recoveryRows(fixture, initial, record).find(row => row.task.id === 'bench').next.alias, 'Reed')
})

test('a no-fit snapshot exposes exactly the uncovered shifts and preserves the prior version', () => {
  const before = unavailable(fixture, 'maple')
  const noFit = {...record, status: 'no_fit', revision: 3, from_revision: 2, version: 2, from_version: 2,
    participant: 'reed', affected: ['bench'], uncovered: ['bench'], replacements: {}, feasible: 0}
  assert.equal(recoverySnapshotsMatch(noFit, before, result, unavailable(before, 'reed'), null), true)
  assert.equal(recoverySnapshotsMatch({...noFit, version: 3}, before, result, unavailable(before, 'reed'), null), false)
  assert.equal(recoveryRows(before, result, noFit).find(row => row.task.id === 'bench').next, undefined)
})

test('receipt claims require successful finality, the intended contract, and the exact recovery calldata', () => {
  const target = {workspace: 'work', event: 'event'}
  const call = abi.calldata.makeCalldataObject('recover', ['work', 'event', 1n, 1n, 'maple-left', 'maple'])
  const receipt = {recipient: address, statusName: 'FINALIZED', txExecutionResultName: 'FINISHED_WITH_RETURN', txExecutionResult: 1,
    txDataDecoded: {callData: call, type: 'call'}}
  assert.equal(recoveryReceiptMatches(receipt, address, target, record), true)
  assert.equal(recoveryReceiptMatches({...receipt, statusName: 'ACCEPTED'}, address, target, record), false)
  assert.equal(recoveryReceiptMatches({...receipt, txExecutionResultName: 'ERROR'}, address, target, record), false)
  assert.equal(recoveryReceiptMatches(receipt, address, {...target, event: 'other'}, record), false)
  assert.equal(recoveryReceiptMatches(receipt, '0x0000000000000000000000000000000000000001', target, record), false)
  const hosted = {...receipt, txDataDecoded: undefined, data: {calldata: {raw: Array.from(abi.calldata.encode(call))}}}
  assert.equal(recoveryReceiptMatches(hosted, address, target, record), true)
})
