#!/usr/bin/env node
// Deliberately small protocol peer; it never calls a model or executes a tool.
import { appendFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

if (process.env.FIXTURE_LAUNCH_LOG) appendFileSync(process.env.FIXTURE_LAUNCH_LOG, JSON.stringify(process.argv.slice(2)) + '\n');
if (process.argv.includes('--version')) {
  process.stdout.write((process.env.FIXTURE_VERSION || '1.19.6') + '\n');
  process.exit(0);
}
const behavior = process.env.FIXTURE_BEHAVIOR || 'normal';
const thinking = process.env.FIXTURE_THINKING === '1';
if (process.env.FIXTURE_PID_FILE) writeFileSync(process.env.FIXTURE_PID_FILE, String(process.pid));
const sessionId = process.env.FIXTURE_SESSION || 'fixture-session';
const modelBehavior = process.env.FIXTURE_MODELS;
const variantBehavior = process.env.FIXTURE_VARIANTS;
let currentModel = 'provider/fast';
let currentVariant = process.env.FIXTURE_VARIANT_CURRENT || 'default';
let variantRemoved = false;
const modelValues = [{value: 'provider/fast', name: 'Fast'}, {value: 'provider/quality', name: 'Quality', description: 'Careful work'}];
if (variantBehavior) modelValues.push({value: 'provider/plain', name: 'Plain'});
const variantValues = () => [{value: 'default', name: 'Default'}, ...(currentModel === 'provider/quality'
  ? [{value: 'thorough', name: 'Thorough', description: 'Take extra time'}, {value: 'maximum', name: 'Maximum'}]
  : [{value: 'quick', name: 'Quick'}])];
const configOptions = () => [{id: 'engine', name: 'Language model', category: 'model', type: 'select', currentValue: currentModel,
  options: [{group: 'provider', name: 'Fixture provider', options: modelValues}]},
  ...(currentModel === 'provider/plain' || variantRemoved ? [] : [{id: 'reasoning', name: 'Reasoning', category: 'thought_level', type: 'select', currentValue: currentVariant,
    options: variantBehavior ? variantValues() : [{value: 'default', name: currentModel === 'provider/quality' ? 'Deep' : 'Standard'}]}])];
const modelState = () => !modelBehavior ? {} : modelBehavior === 'legacy'
  ? {models: {currentModelId: currentModel, availableModels: modelValues.map(({value, ...rest}) => ({modelId: value, ...rest}))}}
  : {configOptions: configOptions(), ...(modelBehavior === 'both' ? {models: {currentModelId: 'legacy', availableModels: [{modelId: 'legacy', name: 'Legacy'}]}} : {})};
let prompt;
let callback;
let formElicitation = false;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const send = message => {
  const bytes = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  // Exercise a Unicode code point and JSON envelope split across arbitrary chunks.
  const split = Math.max(1, bytes.length - 5);
  process.stdout.write(bytes.subarray(0, split));
  process.stdout.write(bytes.subarray(split));
};
const update = text => send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
const thought = text => send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text } } } });
const finish = stopReason => { if (prompt) { send({ id: prompt.id, result: { stopReason } }); prompt = undefined; } };
const lines = createInterface({ input: process.stdin });
lines.on('line', line => {
  const message = JSON.parse(line);
  if (process.env.FIXTURE_LOG) appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({ ...message,
    ...(process.env.FIXTURE_LOG_VERSION === '1' && message.method === 'initialize'
      ? { fixtureVersion: process.env.FIXTURE_VERSION || '1.19.6' } : {}) }) + '\n');
  if (!message.method) {
    if (callback !== undefined && message.id === callback) {
      if (thinking) thought('Ready to report the result.');
      update(JSON.stringify(message.result ?? message.error));
      finish('end_turn');
      callback = undefined;
    }
    return;
  }
  switch (message.method) {
    case 'initialize': {
      if (behavior === 'ignore-init') break;
      // SDK 0.21.0 used by OpenCode 1.19.6 validates these capability objects.
      // https://github.com/agentclientprotocol/typescript-sdk/blob/v0.21.0/src/schema/zod.gen.ts
      const elicitation = message.params?.clientCapabilities?.elicitation;
      if (elicitation != null && (!object(elicitation)
        || ['form', 'url'].some(mode => elicitation[mode] != null && !object(elicitation[mode])))) {
        send({ id: message.id, error: { code: -32602, message: 'Elicitation capabilities must be objects.' } });
        break;
      }
      formElicitation = object(elicitation?.form);
      send({ id: message.id, result: { protocolVersion: process.env.FIXTURE_PROTOCOL ? Number(process.env.FIXTURE_PROTOCOL) : 1,
        agentInfo: { name: 'opencode-fixture', version: process.env.FIXTURE_VERSION || '1.19.6' },
        agentCapabilities: { loadSession: true, mcpCapabilities: { http: behavior !== 'no-http', sse: false } } } });
      break;
    }
    case 'session/new':
      send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'available_commands_update', availableCommands: [{ name: 'fixture' }] } } });
      if (modelBehavior === 'initial-update') send({method: 'session/update', params: {sessionId, update: {sessionUpdate: 'config_option_update', configOptions: []}}});
      send({ id: message.id, result: { sessionId, ...modelState() } });
      break;
    case 'session/load':
      update('old replayed message');
      if (thinking) thought('old replayed thought');
      send({ id: message.id, result: modelState() });
      break;
    case 'session/set_config_option':
      if (modelBehavior === 'unsupported') {send({id: message.id, error: {code: -32601, message: 'Not supported'}}); break;}
      if (message.params.configId === 'reasoning') {
        if (variantBehavior === 'unsupported') {send({id: message.id, error: {code: -32601, message: 'Variant selection not supported'}}); break;}
        if (!variantBehavior || currentModel === 'provider/plain' || variantRemoved || !variantValues().some(option => option.value === message.params.value)) {
          send({id: message.id, error: {code: -32602, message: 'Invalid variant'}}); break;
        }
        if (variantBehavior !== 'unconfirmed') currentVariant = message.params.value;
        if (variantBehavior === 'unexpected-model') currentModel = 'provider/fast';
        // Match v1: confirmation comes from the response, without a notification.
        send({id: message.id, result: {configOptions: configOptions()}});
        break;
      }
      if (!modelValues.some(option => option.value === message.params.value) || message.params.configId !== 'engine') {send({id: message.id, error: {code: -32602, message: 'Invalid model'}}); break;}
      if (modelBehavior !== 'unconfirmed' && currentModel !== message.params.value) {
        currentModel = message.params.value; currentVariant = 'default'; variantRemoved = false;
      }
      send({id: message.id, result: {configOptions: configOptions()}});
      break;
    case 'session/set_model':
      if (modelBehavior !== 'legacy' || !modelValues.some(option => option.value === message.params.modelId)) {send({id: message.id, error: {code: -32602, message: 'Invalid legacy model'}}); break;}
      currentModel = message.params.modelId;
      send({id: message.id, result: {}});
      break;
    case 'session/prompt':
      prompt = message;
      if (thinking) thought('Checking the requested change. ');
      if (modelBehavior === 'notification' || modelBehavior === 'clear') {
        currentModel = 'provider/fast';
        send({method: 'session/update', params: {sessionId, update: {sessionUpdate: 'config_option_update', configOptions: modelBehavior === 'clear' ? [] : configOptions()}}});
      }
      if (variantBehavior === 'notification' || variantBehavior === 'clear') {
        currentVariant = 'default'; variantRemoved = variantBehavior === 'clear';
        send({method: 'session/update', params: {sessionId, update: {sessionUpdate: 'config_option_update', configOptions: configOptions()}}});
      }
      if (behavior === 'hold' || behavior === 'ignore-stop') break;
      if (behavior === 'permission') {
        callback = 7;
        send({ id: callback, method: 'session/request_permission', params: { sessionId,
          toolCall: { toolCallId: 'tool-1', title: 'Fixture write', status: 'pending', kind: 'edit' },
          options: [{ optionId: 'ask-once', name: 'Allow once', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }] } });
      } else if (behavior === 'form') {
        if (!formElicitation) {
          send({ id: message.id, error: { code: -32602, message: 'Form elicitation was not negotiated.' } });
          prompt = undefined;
          break;
        }
        callback = 'question-1';
        send({ id: callback, method: 'elicitation/create', params: { sessionId, mode: 'form', message: 'Choose a label',
          requestedSchema: { type: 'object', properties: { label: { type: 'string' } }, required: ['label'] } } });
      } else if (behavior === 'wrong-session') {
        send({ method: 'session/update', params: { sessionId: 'other-session', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'foreign' } } } });
      } else { update('Hello 🛠'); if (thinking) thought('Ready to report the result.'); finish('end_turn'); }
      break;
    case 'session/cancel':
      if (behavior !== 'ignore-stop') finish('cancelled');
      break;
    case 'test/error': send({ id: message.id, error: { code: -32003, message: 'Provider authentication required.', data: { errorName: 'AuthRequired' } } }); break;
    case 'test/malformed': process.stdout.write('{invalid}\n'); break;
    case 'test/oversize': process.stdout.write('x'.repeat(message.params.bytes)); break;
    case 'test/exit': process.exit(3); break;
    case 'test/echo': send({ id: message.id, result: message.params }); break;
  }
});
if (behavior === 'ignore-stop') { process.on('SIGTERM', () => undefined); setInterval(() => undefined, 1000); }
else lines.on('close', () => process.exit(0));
