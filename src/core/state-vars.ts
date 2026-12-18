/** State_Variables for stateful prototyping (Req 15). */

export type StateVal = string | number | boolean;
export type StateVarType = 'string' | 'number' | 'boolean';
export type StateValues = Record<string, StateVal>;

export interface StateVar {
  name: string;
  type: StateVarType;
  default: StateVal;
}

/** Initial state: every variable at its default (Req 15.1, 15.5). */
export function resetState(defs: readonly StateVar[]): StateValues {
  const out: StateValues = {};
  for (const d of defs) out[d.name] = d.default;
  return out;
}

/** Decimal number syntax only (no hex/binary/octal, no "Infinity"). */
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Applies a user edit. A non-numeric value for a number variable leaves the previous value
 * in place and returns `valid: false` (Req 15.6). Returns a new state object.
 */
export function setVar(
  state: StateValues,
  def: StateVar,
  raw: string | boolean,
): { state: StateValues; valid: boolean } {
  const keep = { state: { ...state }, valid: false };
  switch (def.type) {
    case 'string':
      return { state: { ...state, [def.name]: String(raw) }, valid: true };
    case 'number': {
      if (typeof raw !== 'string' || !DECIMAL.test(raw.trim())) return keep;
      const n = Number(raw);
      return Number.isFinite(n) ? { state: { ...state, [def.name]: n }, valid: true } : keep;
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { state: { ...state, [def.name]: raw }, valid: true };
      if (raw === 'true' || raw === 'false') return { state: { ...state, [def.name]: raw === 'true' }, valid: true };
      return keep;
    }
  }
}

/**
 * Small inline script for the preview document. It mirrors `setVar` / `resetState` in the
 * browser: `[data-state-input]` inputs read and write variables, `[data-state-text]` elements
 * show a value, `[data-state-show]` elements are visible when the boolean equals
 * `data-state-when`, and `[data-state-reset]` restores the defaults.
 */
export function stateRuntimeScript(defs: readonly StateVar[]): string {
  const json = JSON.stringify(defs).replace(/</g, '\\u003c');
  return `(function(){
var defs=${json};
var by={};defs.forEach(function(d){by[d.name]=d;});
function fresh(){var s={};defs.forEach(function(d){s[d.name]=d.default;});return s;}
var state=fresh();
function q(a){return Array.prototype.slice.call(document.querySelectorAll('['+a+']'));}
function render(){
q('data-state-input').forEach(function(el){var v=state[el.getAttribute('data-state-input')];if(document.activeElement!==el||el.getAttribute('aria-invalid')!=='true'){el.value=String(v);}});
q('data-state-text').forEach(function(el){el.textContent=String(state[el.getAttribute('data-state-text')]);});
q('data-state-show').forEach(function(el){el.hidden=String(state[el.getAttribute('data-state-show')])!==el.getAttribute('data-state-when');});
}
function set(def,raw){
var ok=true,v=raw;
if(def.type==='number'){v=/^[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?$/.test(raw.trim())?Number(raw):NaN;ok=isFinite(v);}
else if(def.type==='boolean'){v=raw===true||raw==='true';}
else{v=String(raw);}
if(ok)state[def.name]=v;
return ok;
}
document.addEventListener('input',function(e){
var el=e.target;if(!el||!el.getAttribute)return;
var n=el.getAttribute('data-state-input');if(!n||!by[n])return;
var ok=set(by[n],el.value);
el.setAttribute('aria-invalid',ok?'false':'true');
render();
});
document.addEventListener('click',function(e){
var el=e.target;if(!el||!el.closest)return;
if(el.closest('[data-state-reset]')){state=fresh();q('data-state-input').forEach(function(i){i.setAttribute('aria-invalid','false');});render();}
var t=el.closest('[data-state-toggle]');
if(t){var d=by[t.getAttribute('data-state-toggle')];if(d&&d.type==='boolean'){state[d.name]=!state[d.name];render();}}
});
render();
})();`;
}
