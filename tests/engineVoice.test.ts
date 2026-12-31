import { expect, test, vi } from 'vitest';
import type { AudioEngine } from '../src/audio/AudioEngine';
import { EngineVoice, type EngineState } from '../src/audio/sfx/EngineVoice';

const makeParam = () => ({ value: 0, setTargetAtTime: vi.fn() });
const makeNode = () => {
  const node = { type: '', Q: makeParam(), gain: makeParam(), frequency: makeParam(), pan: makeParam(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), connect: vi.fn((target: unknown) => target) };
  return node;
};

test('聽不到的對手引擎停止運算，靠近後恢復', () => {
  const panner = makeNode();
  const context = { currentTime: 0, createBiquadFilter: makeNode, createGain: makeNode, createOscillator: makeNode, createStereoPanner: () => panner };
  const raceBus = makeNode();
  const voice = new EngineVoice({ context, raceBus } as unknown as AudioEngine, 1);
  const state: EngineState = { speed: 0.5, throttle: true, boosting: false, airborne: false, volume: 0, pan: 0 };
  voice.update(state);
  expect(panner.disconnect).not.toHaveBeenCalled();
  context.currentTime = 0.5;
  voice.update(state);
  voice.update(state);
  expect(panner.disconnect).toHaveBeenCalledTimes(1);
  panner.connect.mockClear();
  voice.update({ ...state, volume: 0.3 });
  expect(panner.connect).toHaveBeenCalledWith(raceBus);
});
