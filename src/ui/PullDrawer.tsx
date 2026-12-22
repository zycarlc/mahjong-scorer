import { useEffect, useState } from 'preact/hooks';
import { pull, pullAll, pullAmount, runningTotals, settleAmount, type Pull, type Puller, type Settle } from '../engine/pull';
import { WIND_NAMES } from '../engine/tiles';
import type { ScoreResult } from '../engine/types';
import { Drawer } from './Drawer';

const PULL_KEY = 'mahjong-scorer:pulls';
const OLD_PULL_KEY = 'mahjong-scorer:pull';

const SETTLE_LABEL: Record<Settle, string> = { collect: '收取', kick: '踢半', cut: '斬拉' };

const validPull = (p: unknown): p is Pull =>
  Array.isArray((p as Pull)?.scores) && (p as Pull).scores.length > 0 && (p as Pull).scores.every((x) => typeof x === 'number');

function loadPullers(): Puller[] {
  try {
    const list = JSON.parse(localStorage.getItem(PULL_KEY) ?? 'null');
    if (Array.isArray(list)) {
      return list
        .filter((x) => typeof x?.id === 'number' && typeof x?.name === 'string')
        .map((x) => ({ id: x.id, name: x.name, pull: validPull(x.pull) ? x.pull : undefined }));
    }
    // 舊版只有單一筆拉賬
    const old = JSON.parse(localStorage.getItem(OLD_PULL_KEY) ?? 'null');
    return validPull(old) ? [{ id: 1, name: '', pull: old }] : [];
  } catch {
    return [];
  }
}

const parseScore = (s: string) => {
  const n = Number(s);
  return s.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** 拉賬資料：存在 localStorage，由 App 持有，好讓頂欄顯示進行中的拉賬數目 */
export function usePullers() {
  const [ps, setPs] = useState<Puller[]>(loadPullers);
  useEffect(() => {
    try {
      localStorage.setItem(PULL_KEY, JSON.stringify(ps));
      localStorage.removeItem(OLD_PULL_KEY);
    } catch {
      // 忽略
    }
  }, [ps]);
  return [ps, setPs] as const;
}

interface Props {
  open: boolean;
  onClose: () => void;
  ps: Puller[];
  setPs: (ps: Puller[]) => void;
  result?: ScoreResult;
}

/** 拉賬抽屜：每位被拉玩家各有一筆拉賬，可單獨拉，或自摸一次拉三家；結算後該家重新開始 */
export function PullDrawer({ open, onClose, ps, setPs, result }: Props) {
  const [name, setName] = useState('');
  const [score, setScore] = useState('');
  const [settled, setSettled] = useState<string>();

  const nextId = () => Math.max(0, ...ps.map((x) => x.id)) + 1;
  const update = (id: number, f: (x: Puller) => Puller) => setPs(ps.map((x) => (x.id === id ? f(x) : x)));
  const addPuller = () => {
    const n = name.trim();
    if (!n) return;
    setPs([...ps, { id: nextId(), name: n }]);
    setName('');
  };

  const all = parseScore(score);
  const doPullAll = () => {
    if (all === undefined || ps.length === 0) return;
    setPs(pullAll(ps, all));
    setScore('');
    setSettled(undefined);
  };

  return (
    <Drawer open={open} onClose={onClose} title="拉賬">
      {settled && (
        <div class="pull-settled" role="status">
          <span>{settled}</span>
          <button class="pull-del" onClick={() => setSettled(undefined)} aria-label="關閉提示">
            ×
          </button>
        </div>
      )}

      {ps.length === 0 && (
        <div class="pull-empty">
          <b>未有拉賬</b>
          <p>食糊的分數不即時找數，而是「拉」落下一局。先加入被拉玩家，再記低本局分數。</p>
        </div>
      )}

      {ps.map((x) => (
        <Ledger
          key={x.id}
          puller={x}
          result={result}
          onChange={(pull) => {
            update(x.id, (y) => ({ ...y, pull }));
            setSettled(undefined);
          }}
          onRename={(n) => update(x.id, (y) => ({ ...y, name: n }))}
          onRemove={() => setPs(ps.filter((y) => y.id !== x.id))}
          onSettled={setSettled}
        />
      ))}

      {ps.length > 1 && (
        <section class="pull-box">
          <div class="field-label">自摸拉全部 <span class="muted small">· 每家同一分數</span></div>
          <div class="pull-input">
            <input type="number" inputMode="decimal" min={0} value={score} placeholder="本局分數" onInput={(e) => setScore((e.target as HTMLInputElement).value)} />
            <button class="btn primary" disabled={all === undefined} onClick={doPullAll}>
              拉 {ps.length} 家
            </button>
          </div>
        </section>
      )}

      <section class="pull-box pull-add">
        <div class="field-label">加入被拉玩家</div>
        <div class="pull-input">
          <input
            type="text"
            value={name}
            placeholder="名字"
            maxLength={12}
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && addPuller()}
          />
          <button class="btn ghost" disabled={!name.trim()} onClick={addPuller}>
            ＋ 加入
          </button>
        </div>
      </section>

      <details class="pull-rules">
        <summary>拉賬玩法</summary>
        <p>食糊的分數不即時結算，而是「拉」落下一局。假設 A 食 B，先把分數記賬（一口），之後：</p>
        <ul>
          <li>
            <b>拉</b>：A 再食 B 或 A 自摸 → 記下分數 × 1.5（向上取整）＋ 本局分數，口數加一（拉兩口、三口……）。
          </li>
          <li>
            <b>多家</b>：每位被拉玩家各有獨立的拉賬，可加入名字分別拉；自摸可用「拉全部」一次拉三家。
          </li>
          <li>
            <b>不變</b>：A 食 B 以外的兩家 → 繼續記下，不用按任何掣。
          </li>
          <li>
            <b>收取</b>：A、B 以外的人食糊，或 B 食另外兩家 → A 收取記下的全數。
          </li>
          <li>
            <b>踢半</b>：B 食 A 或 B 自摸 → B 付 A 記下分數的一半（向下取整）。
          </li>
          <li>
            <b>斬拉</b>：被拉三口或以上，可於下一局擲骰前提出不再拉 → 付記下的全數。
          </li>
          <li>每一口的本局分數都會記下，可直接修改或刪除，之後各口會自動重算（1.5 倍以上一口的累計計算）。</li>
          <li>收取、踢半或斬拉結算後，拉賬清零重新開始。</li>
          <li>暗槓、七搶一、兩台花等中途獎勵即時收取，不受拉賬影響。</li>
        </ul>
      </details>
    </Drawer>
  );
}

/** 單一被拉玩家的拉賬：記賬、拉、修改各口，以及結算 */
function Ledger({
  puller,
  result,
  onChange,
  onRename,
  onRemove,
  onSettled,
}: {
  puller: Puller;
  result?: ScoreResult;
  onChange: (p: Pull | undefined) => void;
  onRename: (name: string) => void;
  onRemove: () => void;
  onSettled: (msg: string) => void;
}) {
  const p = puller.pull;
  const [score, setScore] = useState('');
  const n = parseScore(score);
  const label = puller.name || '被拉玩家';

  const settle = (how: Settle) => {
    if (!p) return;
    onSettled(`${label} ${SETTLE_LABEL[how]}：付 ${settleAmount(p, how)} 分（原記 ${pullAmount(p)} 分，拉 ${p.scores.length} 口），拉賬已重新開始`);
    onChange(undefined);
  };

  const editScore = (i: number, v: number) => onChange({ scores: p!.scores.map((x, j) => (j === i ? v : x)) });

  const removeScore = (i: number) => {
    const scores = p!.scores.filter((_, j) => j !== i);
    onChange(scores.length ? { scores } : undefined);
  };

  const totals = p ? runningTotals(p.scores) : [];
  const amount = totals.at(-1) ?? 0;
  const kou = p?.scores.length ?? 0;

  return (
    <section class={p ? 'pull-ledger active' : 'pull-ledger'}>
      <div class="pull-head">
        <input class="pull-name" type="text" value={puller.name} placeholder="被拉玩家" maxLength={12} aria-label="被拉玩家名字" onChange={(e) => onRename((e.target as HTMLInputElement).value.trim())} />
        {p ? (
          <div class="pull-status">
            <span class="pull-amount">{amount}</span>
            <span class="muted small">分</span>
            <span class="pull-kou">{kou} 口</span>
          </div>
        ) : (
          <span class="muted small">未記賬</span>
        )}
        <button class="pull-del" onClick={onRemove} aria-label={`移除${label}`}>
          ×
        </button>
      </div>
      {p && (
        <ol class="pull-log">
          {p.scores.map((x, i) => (
            <li key={i}>
              <span class="pull-no">第 {i + 1} 口</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                value={x}
                aria-label={`${label}第 ${i + 1} 口本局分數`}
                onChange={(e) => {
                  const el = e.target as HTMLInputElement;
                  const v = parseScore(el.value);
                  if (v !== undefined) editScore(i, v);
                  else el.value = String(x);
                }}
              />
              <span class="pull-calc">{i === 0 ? `= ${totals[0]}` : `${totals[i - 1]} × 1.5 + ${x} = ${totals[i]}`}</span>
              <button class="pull-del" onClick={() => removeScore(i)} aria-label={`刪除第 ${i + 1} 口`}>
                ×
              </button>
            </li>
          ))}
        </ol>
      )}

      <div class="pull-input">
        <input type="number" inputMode="decimal" min={0} value={score} placeholder="本局分數" onInput={(e) => setScore((e.target as HTMLInputElement).value)} />
        <button
          class="btn primary"
          disabled={n === undefined}
          onClick={() => {
            onChange(pull(p, n!));
            setScore('');
          }}
        >
          {p ? '拉' : '記賬'}
        </button>
      </div>
      {result?.valid && (
        <div class="chips">
          {result.payments.map((pay) => (
            <button key={pay.seat} class="chip" onClick={() => setScore(String(pay.amount))}>
              填入{WIND_NAMES[pay.seat]}家付 {pay.amount}
            </button>
          ))}
        </div>
      )}

      {p && (
        <div class="pull-actions">
          <button class="btn ghost" onClick={() => settle('collect')}>
            收取 {amount}
          </button>
          <button class="btn ghost" onClick={() => settle('kick')}>
            踢半 {settleAmount(p, 'kick')}
          </button>
          {kou >= 3 && (
            <button class="btn ghost" onClick={() => settle('cut')}>
              斬拉 {amount}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
