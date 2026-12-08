// A pick that stops before its steps: refused, its line in the plan's errors, or already as answered, its line in
// `unchanged`. The stop carries the line, so a caller tells it from a settled part by its shape, never by a count.
import type { Plan, Stop } from '../types.ts';

export const refuse = (out: Plan, line: string): Stop => { out.errors.push(line); return { stop: line }; };
export const leaveUnchanged = (out: Plan, line: string): Stop => { out.unchanged.push(line); return { stop: line }; };
export const isStop = (value: object | undefined): value is Stop => value !== undefined && 'stop' in value;
