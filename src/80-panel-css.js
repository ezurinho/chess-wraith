// Shadow-DOM panel, same design language as NITRO WRAITH: one token block, six
// themes that only move accents and background, a rail of views, cards with an
// accent spine, and motion that only explains state. Closed shadow root, so the
// page cannot style it and cannot find it by id.

const PANEL_CSS = `
:host{all:initial}
*,*::before,*::after{box-sizing:border-box}
@property --nt-hue{syntax:'<number>';inherits:true;initial-value:0}
@media (prefers-reduced-motion: reduce){
  .panel *,.panel *::before,.panel *::after{
    animation-duration:.001ms !important;animation-iteration-count:1 !important;
    transition-duration:.001ms !important;scroll-behavior:auto !important;
  }
  .panel[data-theme="rgb"],.panel[data-theme="rgb"]::after{animation:none !important}
}
.panel{
  --acc:#35ea86;--acc-2:#9bf7c5;
  --acc-dim:color-mix(in srgb,var(--acc) 14%,transparent);
  --line:color-mix(in srgb,var(--acc) 12%,transparent);
  --line-strong:color-mix(in srgb,var(--acc) 26%,transparent);
  --ink:#e9f7ef;--ink-2:#cfe9db;--dim:#7d9188;--dim-2:#7f9389;
  --warn:#ffb340;--bad:#ff6f6f;--info:#63c8ff;
  --ink-warn:color-mix(in srgb,var(--warn) 30%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 25%,var(--ink));
  --ink-on-acc:#06110b;
  --card:rgba(255,255,255,.028);
  --bg-hi:rgba(12,17,14,.985);--bg-lo:rgba(5,8,6,.995);
  --verdict-white:#e9f7ef;--verdict-black:#050806;
  --font-ui:ui-sans-serif,-apple-system,'Segoe UI',system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  position:fixed;top:16px;right:16px;z-index:2147483000;
  display:flex;flex-direction:column;width:400px;max-width:calc(100vw - 32px);
  max-height:calc(100vh - 32px);overflow:hidden;
  color:var(--ink);
  background:var(--bg-lo);
  border:1px solid var(--line-strong);border-radius:13px;
  box-shadow:none;
  font:13px/1.45 var(--font-mono);-webkit-font-smoothing:antialiased;user-select:none;
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both;
}
@keyframes nt-boot{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
.panel,.panel[data-theme="carbon"]{color-scheme:dark}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#a78bfa;--ink:#e8fbf7;--ink-2:#c3ece5;--dim:#7c9a98;--dim-2:#789693;--bg-hi:rgba(7,19,20,.985);--bg-lo:rgba(4,10,13,.995)}
.panel[data-theme="sunset"]{--acc:#ff9a5c;--acc-2:#ff77b0;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#a08a80;--dim-2:#9c877d;--bg-hi:rgba(24,12,11,.985);--bg-lo:rgba(12,6,8,.995)}
.panel[data-theme="ice"]{--acc:#66e3ff;--acc-2:#d7f7ff;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#7e97a4;--dim-2:#7a93a0;--bg-hi:rgba(8,16,24,.985);--bg-lo:rgba(4,8,14,.995)}
.panel[data-theme="violet"]{--acc:#c08bff;--acc-2:#f0a9ff;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#93849f;--dim-2:#8f809b;--bg-hi:rgba(18,11,27,.985);--bg-lo:rgba(8,5,14,.995)}
.panel[data-theme="rgb"]{
  --nt-hue:0;--nt-hue-period:6s;
  --acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);
  --ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#8d90a6;--dim-2:#8a8da3;
  --bg-hi:rgba(11,11,19,.985);--bg-lo:rgba(5,5,10,.995);
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite;
}
.panel[data-theme="rgb"][data-rgb-speed="fast"]{--nt-hue-period:3s}
.panel[data-theme="rgb"][data-rgb-speed="slow"]{--nt-hue-period:12s}
.panel[data-theme="rgb"]::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;border:1px solid hsl(var(--nt-hue) 92% 68%);z-index:6}
.panel[data-theme="rgb"] .title{color:hsl(var(--nt-hue) 92% 72%)}
@keyframes nt-rgb-hue{from{--nt-hue:0}to{--nt-hue:360}}

.head{position:relative;display:flex;align-items:center;gap:8px;padding:10px 11px 8px;cursor:grab;touch-action:none}
.head:active{cursor:grabbing}
.head::after{content:'';position:absolute;left:11px;right:11px;bottom:0;height:1px;background:var(--line)}
.mark{position:relative;flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;color:var(--acc);
  background:color-mix(in srgb,var(--acc) 12%,var(--bg-hi));
  border:1px solid var(--line-strong)}
.mark svg{width:17px;height:17px;display:block}
.dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.panel[data-state="running"] .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .dot{background:var(--warn)}
.panel[data-state="warn"] .dot{background:var(--bad)}
@keyframes nt-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.mark .dot{position:absolute;right:-2px;top:-2px;width:5px;height:5px;outline:2px solid var(--bg-hi)}
.brand{flex:1 1 auto;min-width:0}
.title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:800 12px/1.15 var(--font-ui);letter-spacing:.07em;text-transform:lowercase;color:var(--ink)}
.sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font:600 8.5px/1 var(--font-ui);letter-spacing:.13em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc);font-weight:700}
.txtbtn{all:unset;flex:none;display:grid;place-items:center;min-width:26px;height:24px;padding:0 4px;border-radius:6px;cursor:pointer;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);font:700 8px/1 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--acc-2);background:var(--acc-dim);border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad)}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent);border-color:color-mix(in srgb,var(--bad) 40%,transparent)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,[role="switch"]:focus-visible{outline:2px solid var(--acc);outline-offset:2px}

.chips{display:flex;align-items:center;gap:6px;padding:0 11px 9px}
.chip{all:unset;flex:none;padding:4px 9px;border-radius:999px;cursor:pointer;
  font:700 8.5px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;
  color:var(--dim-2);background:rgba(255,255,255,.04);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong)}
.chip:active{transform:scale(.96)}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 32%,transparent)}
.chip.afk.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 40%,transparent)}
.chip.warn{color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 10%,transparent);border-color:color-mix(in srgb,var(--warn) 28%,transparent)}
.chip .k{color:color-mix(in srgb,currentColor 55%,transparent);margin-right:4px}
/* Simple is the default view: the eval, the best move, the lines and the
   on/off chips. Advanced opens the other tabs and every card. */
.panel[data-mode="simple"] .tab[data-tab-btn="tune"],
.panel[data-mode="simple"] .tab[data-tab-btn="info"],
.panel[data-mode="simple"] .tab[data-tab-btn="stats"]{display:none}
.panel[data-mode="simple"] .adv-card{display:none}
.panel.mode-swap .views{animation:cw-mode-in .18s cubic-bezier(.2,.9,.25,1) both}
@keyframes cw-mode-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.pace{margin-left:auto;font:600 8px/1 var(--font-mono);letter-spacing:.06em;color:var(--dim-2);text-transform:lowercase}

.race-line{height:2px;margin:0 11px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden;opacity:0;transition:opacity .2s}
.panel[data-state="running"] .race-line{opacity:1}
.race-line i{display:block;height:100%;transform:scaleX(var(--fill,0));transform-origin:left center;
  background:var(--acc)}

.main{display:flex;flex:1 1 auto;min-height:0}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:transparent}
.tab{all:unset;position:relative;padding:9px 3px 8px;text-align:center;cursor:pointer;color:var(--dim-2);font:700 10px/1.2 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;border-bottom:2px solid transparent;transition:color .15s,border-color .15s}
.tab:hover{color:var(--ink-2);background:var(--acc-dim)}
.tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-3px}
.tab:active{transform:translateY(1px)}

.views{flex:1 1 auto;min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 15px 15px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:6px}
.views::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--acc) 22%,transparent);border-radius:99px}
.view{display:none}
.panel[data-tab="live"] .v-live,.panel[data-tab="tune"] .v-tune,.panel[data-tab="info"] .v-info,.panel[data-tab="stats"] .v-stats{display:block;animation:nt-view .28s cubic-bezier(.2,.9,.25,1) both}
@keyframes nt-view{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.view-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 1px 8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.view-head span{display:inline-flex;align-items:center;gap:6px;font:800 7.5px/1 var(--font-ui);letter-spacing:.18em;text-transform:lowercase;color:var(--acc)}
.view-head span::before{content:'';width:10px;height:1px;border-radius:99px;background:var(--acc)}
.chart{display:flex;align-items:flex-end;gap:3px;height:56px;padding:8px 1px 0;margin-bottom:2px}
.bar{flex:1 1 0;min-width:3px;border-radius:3px 3px 0 0;background:var(--dim-2);opacity:.9}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong);opacity:1}
.view-head b{font:600 8px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2);text-align:right}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;padding:8px 2px 9px}
.stat{text-align:center;min-width:0}
.stat b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:700 30px/1 var(--font-mono);letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--ink);transition:color .25s}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:20px}
.stat b.bump{animation:nt-bump .32s cubic-bezier(.34,1.4,.5,1)}
@keyframes nt-bump{0%{transform:scale(1)}35%{transform:scale(1.11)}100%{transform:scale(1)}}
.stat span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);letter-spacing:.17em;text-transform:lowercase;color:var(--dim)}
.sep{display:block;width:1px;height:34px;background:var(--line-strong)}

.verdict{display:grid;gap:7px;margin:0 0 11px;padding:11px 12px;border:1px solid var(--line);border-radius:9px;background:var(--card)}
.verdict-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.verdict-h span{font:700 8px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:800 18px/1.1 var(--font-ui);letter-spacing:.02em;color:var(--ink)}
.verdict-bar{position:relative;height:8px;border-radius:2px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{display:block;height:100%;width:50%;background:var(--verdict-white);transition:width .25s}
.verdict-mid{position:absolute;left:50%;top:-1px;bottom:-1px;width:1px;background:var(--acc);opacity:.9}
.verdict-f{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.35 var(--font-ui);color:var(--dim)}
.verdict-f b{flex:none;font:600 10px/1.35 var(--font-mono);color:var(--ink-2)}
.verdict-x{font:500 11px/1.4 var(--font-ui);color:var(--ink-2);padding-top:7px;border-top:1px solid var(--line)}
.verdict-x:empty{display:none}
.mlacc{display:grid;gap:2px;padding:0 0 8px;margin:0 0 8px;border-bottom:1px solid var(--line)}
.mlacc-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.mlacc-row b{font:600 10px/1.4 var(--font-mono);color:var(--ink-2)}
.mlsum{margin:0 0 8px;padding:0 0 7px;border-bottom:1px solid var(--line);font:600 9.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.mlsum[data-state="rated"]{color:var(--ink-2)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}

/* Winning chances: the same read as the bar, drawn over the game. The dot
   moves with a short transform transition; the area fades in on the first
   score. No gradient, no glow. */
.evalgraph{margin:0 0 11px;padding:9px 10px 6px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.eg-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:3px}
.eg-h span{font:700 9px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 11px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.eg-svg{display:block;width:100%;height:48px;overflow:visible}
.eg-mid{stroke:var(--line-strong);stroke-width:.6;stroke-dasharray:2 3}
.eg-area{fill:var(--acc);opacity:.14;transition:opacity .18s ease}
.eg-line{fill:none;stroke:var(--acc);stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.eg-dot{fill:var(--acc);transition:transform .18s cubic-bezier(.2,.9,.25,1)}
.evalgraph[data-state="idle"] .eg-line,.evalgraph[data-state="idle"] .eg-dot{opacity:.35}
@media (prefers-reduced-motion: reduce){.eg-dot,.eg-area{transition:none}}

.card{position:relative;margin-bottom:11px;padding:12px 13px 12px;border-radius:11px;
  background:var(--card);border:1px solid var(--line);
  transition:border-color .2s,transform .18s}
.card:last-child{margin-bottom:2px}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:99px;
  background:var(--acc);opacity:.85}
.card-h{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;margin-bottom:9px}
.card-t{font:800 10px/1 var(--font-ui);letter-spacing:.16em;text-transform:lowercase;color:var(--ink-2)}
.card-s{font:600 9.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 8px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.panel[data-state="running"] .card-s.live{color:var(--acc)}

.move-status{display:flex;align-items:center;gap:7px;margin:0 1px 9px;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,.025);border:1px solid var(--line);font:600 10px/1.2 var(--font-ui);color:var(--dim);transition:border-color .2s,background .2s}
.move-status b{flex:none;font-weight:700;color:var(--ink-2)}
.move-status .move-detail{margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 8.5px/1.2 var(--font-mono);color:var(--dim-2)}
.move-dot{width:5px;height:5px;border-radius:50%;background:var(--dim-2);flex:none}
.move-status[data-tone="you"] .move-dot{background:var(--acc)}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}
.lines{display:flex;flex-direction:column;gap:3px}
.line{display:flex;gap:8px;font:12px/1.5 var(--font-mono);white-space:nowrap;overflow:hidden}
.line b{flex:none;min-width:44px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child b{color:var(--acc)}
.line span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{padding:6px 1px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.movelog{display:flex;flex-direction:column;gap:1px;max-height:98px;overflow:auto;overscroll-behavior:contain}
.review-strip{display:flex;align-items:flex-end;gap:4px;min-height:25px;margin-top:9px;padding-top:8px;border-top:1px solid var(--line)}
.review-bar{flex:1 1 0;min-width:5px;border-radius:3px 3px 1px 1px;background:var(--acc);opacity:.82}
.review-bar.clean{opacity:.3}
.review-bar.bad{background:var(--bad);opacity:.85}
.review-empty{padding:2px 0;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.eval-chart{position:relative;height:86px;margin-top:9px;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--bg-2,transparent)}
.eval-chart svg{display:block;width:100%;height:100%}
.eval-chart .ec-mid{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.eval-chart .ec-line{fill:none;stroke:var(--ink-2);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.eval-chart .ec-white{fill:var(--acc);opacity:.26}
.eval-chart .ec-black{fill:var(--bad);opacity:.24}
.eval-chart .ec-mark{fill:var(--bad);stroke:var(--bg,#111);stroke-width:.6;vector-effect:non-scaling-stroke}
.eval-chart .ec-mark.warn{fill:var(--warn)}
.eval-chart .ec-live{fill:var(--acc);stroke:var(--bg,#111);stroke-width:1;vector-effect:non-scaling-stroke;transition:transform 180ms ease}
.eval-chart .ec-cap{font:600 9px/1 var(--font-ui);fill:var(--dim);letter-spacing:.04em}
@media (prefers-reduced-motion:reduce){.eval-chart .ec-live{transition:none}}
.mlrow{display:flex;align-items:baseline;gap:7px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04);font:600 11px/1.35 var(--font-ui)}
.mlrow:first-child{animation:ml-in .16s ease both}
.mlrow:last-child{border-bottom:0}
.mlrow b{flex:0 0 30px;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.mlrow .msan{flex:none;font:700 11px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap}
.mlrow .mop{flex:1 1 auto;min-width:0;font:600 9.5px/1.35 var(--font-ui);letter-spacing:.01em;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mlrow .mop:empty{visibility:hidden}
.mlrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;color:var(--dim)}
.mlrow .mq.good{color:var(--acc);border-color:color-mix(in srgb,var(--acc) 35%,transparent)}
.mlrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.mlrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.mlrow .mcp{flex:0 0 auto;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim)}
@keyframes ml-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}

.rows{display:grid;gap:1px;margin-top:2px}
.row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:4px 0;font:500 11.5px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.row:last-child{border-bottom:0}
.row b{font:600 12px/1.45 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.row b .score{color:var(--dim);font-weight:500}

.seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:8px}
.seg button{all:unset;display:grid;place-items:center;padding:6px 2px;border-radius:8px;cursor:pointer;text-align:center;
  font:700 9px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim);
  background:rgba(255,255,255,.035);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s}
.seg button:hover{color:var(--ink-2);border-color:var(--line-strong)}
.seg button[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 38%,transparent)}
.set{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.03)}
.set:last-child{border-bottom:0}
.set-lbl{font:500 10.5px/1.35 var(--font-ui);color:var(--ink-2);min-width:0}
.set-lbl i{display:block;font-style:normal;color:var(--dim-2);font-size:8.5px;letter-spacing:.04em}
.set-val{display:flex;align-items:center;gap:6px;flex:none}
.set-on{font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--acc-2)}
.num{width:58px;padding:3px 6px;border-radius:6px;border:1px solid var(--line);background:rgba(0,0,0,.28);
  color:var(--ink-2);font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{all:unset;position:relative;width:34px;height:18px;border-radius:999px;cursor:pointer;background:rgba(255,255,255,.08);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--dim);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 45%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(16px);background:var(--acc)}
.themes{display:flex;gap:6px;margin:2px 0 9px}
.theme{all:unset;flex:1;height:22px;border-radius:7px;cursor:pointer;border:1px solid var(--line);position:relative;overflow:hidden}
.theme i{position:absolute;inset:0;display:block}
.theme[aria-pressed="true"]{border-color:var(--acc)}
.th-carbon i{background:#35ea86}
.th-aurora i{background:#3fe0c5}
.th-sunset i{background:#ff9a5c}
.th-ice i{background:#66e3ff}
.th-violet i{background:#c08bff}
.th-rgb i{background:hsl(var(--nt-hue,0) 88% 62%)}

.kbd{display:inline-block;padding:1px 5px;border-radius:4px;border:1px solid var(--line-strong);background:rgba(0,0,0,.3);
  font:600 8.5px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:3px 0;font:500 10px/1.5 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.info-row:last-child{border-bottom:0}
.info-row b{font:600 10px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 45%,transparent)}
.foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 11px;border-top:1px solid var(--line);
  font:600 8.5px/1 var(--font-mono);letter-spacing:.05em;text-transform:lowercase;color:var(--dim-2)}
.warnline{color:var(--ink-warn);font-size:8.5px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.resize{position:absolute;right:2px;bottom:2px;z-index:5;width:16px;height:16px;cursor:nwse-resize;touch-action:none;
  opacity:.55;border-right:2px solid var(--line-strong);border-bottom:2px solid var(--line-strong);border-radius:0 0 10px 0;
  transition:opacity .15s,border-color .15s}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc);outline:none}
.resize::after{content:'';position:absolute;right:4px;bottom:4px;width:6px;height:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;color:var(--dim);opacity:.8}
.size-hint{position:absolute;right:22px;bottom:7px;z-index:6;padding:2px 6px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(4,8,6,.92);color:var(--ink-2);font:700 9.5px/1.5 var(--font-mono);letter-spacing:.04em;pointer-events:none;opacity:0;transform:translateY(3px);transition:opacity .12s ease,transform .12s ease}
.size-hint[data-open="true"]{opacity:1;transform:none}
.history{padding:6px 11px 0;font-size:8.5px;line-height:1.45;color:var(--dim-2);display:flex;flex-direction:column;gap:2px}
.history[hidden]{display:none}
.history span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history b{color:var(--ink);font-weight:600;margin-right:6px}
.panel[data-collapsed="true"]{width:auto}
.panel[data-collapsed="true"] .body{display:none}
.panel[data-collapsed="true"] .head{border-bottom:0}
.panel[data-collapsed="true"] .head::after{display:none}
.upd{display:inline-flex;align-items:center;gap:4px;flex:none;margin-right:2px;padding:3px 7px;border-radius:99px;border:1px solid color-mix(in srgb,var(--acc) 42%,transparent);background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--acc);font:800 0px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .16s ease,border-color .16s ease,transform .12s ease}
.upd:hover{background:color-mix(in srgb,var(--acc) 24%,transparent);border-color:color-mix(in srgb,var(--acc) 70%,transparent)}
.upd:active{transform:scale(.96)}
.upd svg{width:11px;height:11px;flex:none}
/* The label is always visible so the update control can be found at a glance;
   it uses its own smaller size so the header title keeps its full room. */
.upd span{display:inline;font-size:8px;letter-spacing:.08em;text-transform:lowercase;line-height:1}
/* The title's intrinsic width with the UI font is about 113 px at 12 px/800;
   the brand never drops below that, so the pill label can never squeeze it. */
@media (min-width: 900px){
  .head .brand{min-width:118px;flex:1 1 auto}
  .upd span{font-size:8.5px}
}
.upd[data-newer="true"]{animation:nt-pulse 1.9s ease-in-out infinite}
.themes .theme-toggle{flex:0 0 auto;height:22px;padding:0 8px}
.theme-toggle{flex:none;padding:5px 10px;border-radius:999px;border:1px solid var(--line-strong);background:rgba(255,255,255,.04);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,transform .12s}
.theme-toggle:hover{color:var(--ink);border-color:var(--acc)}
.theme-toggle:active{transform:scale(.97)}
.panel[data-theme="paper"] .theme-toggle{background:#fbf8f1;border-color:var(--line-strong);color:var(--ink)}
.upd-note{margin:6px 0 0;color:var(--dim);font:10px/1.4 var(--font-ui);border-left:2px solid var(--acc);padding-left:7px}.upd[hidden]{display:none}
.agent-card{border-color:var(--line-strong)}
.agent-line{display:flex;align-items:baseline;gap:7px;padding:7px 9px 7px 10px;border-radius:8px;background:rgba(255,255,255,.03);border:1px solid var(--line);font:600 10.5px/1.45 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2);overflow-wrap:anywhere}
.agent-line::before{content:'';flex:none;width:6px;height:6px;border-radius:50%;background:var(--dim-2);transform:translateY(-1px)}
.agent-line[data-state="ok"]::before{background:var(--acc);animation:nt-pulse 1.9s ease-in-out infinite}
.agent-line[data-state="warn"]::before{background:var(--warn)}
.agent-card .card-s[data-state="ok"]{color:var(--acc)}
.panel[data-theme="paper"] .agent-line{background:#f5f0e4;border-color:var(--line-strong)}
@keyframes nt-pulse{0%,100%{opacity:1}55%{opacity:.45}}
.card-actions{display:flex;gap:6px;padding:7px 0 0}
.card-actions .act{flex:1;padding:5px 8px;border-radius:7px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc)}
.band{display:grid;gap:5px;margin:2px 0 9px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.022);border:1px solid var(--line)}
.band-h{display:flex;align-items:baseline;justify-content:space-between;font:700 7.5px/1 var(--font-ui);letter-spacing:.14em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 11px/1 var(--font-mono);letter-spacing:0;color:var(--acc)}
.band-bar{height:5px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden}
.band-bar i{display:block;height:100%;transform:scaleX(var(--band,0));transform-origin:left center;background:var(--acc);transition:transform .3s}
.band-f{display:flex;justify-content:space-between;font:600 8px/1 var(--font-mono);color:var(--dim)}
.band-f b{color:var(--ink-2);font-weight:600}

/* Flat refresh: one accent, solid surfaces, no shadow. The panel is a tool,
   not a card on a marketing page. Text is larger and the spacing is even. */
.body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.panel{
  --acc:#4cc98a;--acc-2:#4cc98a;
  --line:#293a31;--line-strong:#3b5447;
  --ink:#f2f7f4;--ink-2:#d5e5db;--dim:#9aada1;--dim-2:#9aada1;
  --card:#151d18;--bg-hi:#151d18;--bg-lo:#0d1411;
  width:400px;max-width:calc(100vw - 32px);border-radius:12px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13px/1.5 var(--font-ui);
}
.panel[data-theme="carbon"]{--acc:#4cc98a;--acc-2:#4cc98a;--bg-hi:#151d18;--bg-lo:#0d1411}
.panel[data-theme="aurora"]{--acc:#2dd4bf;--acc-2:#2dd4bf;--bg-hi:#0f1d1c;--bg-lo:#0a1514}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#f59e6b;--bg-hi:#221512;--bg-lo:#160d0b}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#67c9e8;--bg-hi:#0f1b23;--bg-lo:#0a1319}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#b79bf0;--bg-hi:#1a1424;--bg-lo:#120d1a}
.panel[data-theme="rgb"]{--acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--bg-hi:#16111c;--bg-lo:#0c0910;animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite}
.head{padding:14px 14px 11px;gap:10px}
.head::after{left:14px;right:14px}
.mark{width:30px;height:30px;border-radius:8px}
.title{font-size:14px;letter-spacing:.08em}
.sub{font-size:10px;letter-spacing:.05em;margin-top:3px}
.txtbtn{min-width:30px;height:26px;padding:0 6px;font-size:9.5px}
.chips{padding:0 14px 12px;gap:7px}
.chip{padding:6px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.pace{font-size:9px}
.tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.views{padding:14px 14px 16px}
.view-head{margin:0 0 12px;padding-bottom:8px}
.view-head span{font-size:10px;letter-spacing:.08em}
.view-head b{font-size:9px}
.hero{padding:10px 2px 14px}
.stat b{font-size:32px}
.stat b.mid{font-size:24px}
.stat span{font-size:9px;letter-spacing:.1em;margin-top:7px}
.card{padding:12px 12px 13px;margin-bottom:11px;border-radius:10px;box-shadow:none}
.card:hover{box-shadow:none}
.made{margin-left:auto;font:600 8.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-h{gap:4px 8px;margin-bottom:10px}
.card-t{font-size:10px;letter-spacing:.1em}
.card-s{font-size:9.5px}
.card-age{font-size:9px}
.line{font-size:12px;gap:8px}
.line b{min-width:46px}
.empty{font-size:11.5px}
.row{font-size:12px;padding:5px 0;gap:12px}
.row b{font-size:12px}
.set{padding:6px 0}
.set-lbl{font-size:11.5px}
.set-lbl i{font-size:9.5px}
.num{width:66px;padding:5px 7px;border-radius:6px;font-size:12px}
.sw{width:38px;height:20px}
.sw::after{width:14px;height:14px;top:2px;left:2px}
.sw[aria-checked="true"]::after{transform:translateX(18px)}
.themes{gap:8px;margin:4px 0 12px}
.theme{height:26px;border-radius:6px}
.seg{gap:6px;margin-bottom:10px}
.seg button{padding:8px 4px;border-radius:6px;font-size:10px;letter-spacing:.04em}
.card-actions .act{padding:8px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.band{padding:10px 11px;border-radius:8px;background:var(--card)}
.band-h{font-size:9px;letter-spacing:.08em}
.band-h b{font-size:13px}
.band-f{font-size:9px}
.band-bar{height:6px;border-radius:0;background:#23332a}
.foot{padding:9px 14px;font-size:9px;letter-spacing:.04em}
.history{padding:8px 14px 0;font-size:10px}
.upd{padding:3px 6px}
.upd span{font-size:9px;letter-spacing:.05em}
.upd[data-newer="true"]{animation:none}
.kbd{font-size:9px;padding:2px 5px;border-radius:4px}
.info-row{font-size:11.5px;padding:5px 0;gap:12px}
.foot .warnline{font-size:9px}
.size-hint{font-size:10px}

/* Stats chart: a fixed 0-100 cp scale, so a taller bar always means a worse
   game and two panels can be compared without guessing the scale. */
.opening-list{display:grid;gap:2px;margin-top:7px;padding-top:5px;border-top:1px solid var(--line)}
.opening-cap{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.opening-sort{all:unset;cursor:pointer;padding:2px 6px;border-radius:5px;border:1px solid var(--line);color:var(--dim-2);font:700 8px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.opening-sort:hover,.opening-sort:focus-visible{color:var(--acc-2);border-color:var(--line-strong)}
.opening-row{all:unset;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:baseline;padding:4px 2px;cursor:pointer;border-radius:4px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.opening-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-row[aria-current="true"]{color:var(--ink);background:var(--acc-dim)}
.opening-row b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2)}
.opening-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.time-cap{margin-top:7px}
.worst-list{display:grid;gap:2px;margin-top:2px}
.worst-row{all:unset;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:baseline;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);border-radius:4px;cursor:pointer;font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.worst-row:last-child{border-bottom:0}
.worst-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.worst-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.worst-row[aria-current="true"]{background:var(--acc-dim)}
.worst-row[data-unknown="true"]{cursor:default}
.worst-row[data-unknown="true"]:hover{background:none;color:var(--dim)}
.worst-row[data-static="true"]{cursor:default}
.worst-row[data-static="true"]:hover{background:none;color:var(--dim)}
.worst-row .wr-main{display:grid;gap:1px;min-width:0}
.worst-row .wr-head{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:baseline;min-width:0}
.worst-row .wr-head b{font:600 11px/1.45 var(--font-ui);color:var(--ink-2)}
.worst-row .wr-head span{font:500 10.5px/1.45 var(--font-mono);color:var(--dim)}
.worst-row .wr-meta{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap;text-align:right}
.worst-row i{display:block;font:500 10.5px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2);overflow-wrap:anywhere}
.drill-list{display:grid;gap:2px;margin-top:2px}
.drill-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;align-items:start;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.drill-row:last-child{border-bottom:0}
.drill-main{display:grid;gap:2px;min-width:0}
.drill-title{all:unset;box-sizing:border-box;min-width:0;font:600 11px/1.45 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
button.drill-title{cursor:pointer}
button.drill-title:hover{color:var(--acc)}
button.drill-title:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
button.drill-title[aria-current="true"]{color:var(--acc)}
.drill-detail{font:500 10.5px/1.4 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.drill-meta{font:600 9px/1.4 var(--font-mono);color:var(--dim);text-transform:lowercase}
.drill-row[data-status="due"] .drill-meta{color:var(--acc)}
.drill-acts{display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.drill-btn{all:unset;box-sizing:border-box;padding:4px 7px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:border-color .15s,color .15s,background .15s}
.drill-btn:hover{border-color:var(--acc);color:var(--acc);background:var(--acc-dim)}
.drill-btn:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
@media (max-width:420px){.drill-row{grid-template-columns:minmax(0,1fr)}.drill-acts{justify-content:flex-start}}
.retry-card .retry-prompt{font:600 11px/1.4 var(--font-ui);color:var(--ink-2);margin:2px 0 6px}
.retry-board{display:grid;grid-template-columns:repeat(8,1fr);width:min(232px,100%);aspect-ratio:1/1;border:1px solid var(--line-strong);border-radius:8px;overflow:hidden;margin:0 auto 6px;background:var(--surface-2)}
.retry-board[hidden]{display:none}
.retry-cell{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;font:400 clamp(13px,4.2vw,21px)/1 "Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif;user-select:none}
.retry-cell.light{background:#e9e2d0}
.retry-cell.dark{background:#6f8f5f}
.retry-cell:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}
.retry-cell.sel{outline:2px solid var(--acc);outline-offset:-2px}
.retry-cell.target::after{content:'';position:absolute;width:26%;height:26%;border-radius:50%;background:rgba(20,26,22,.45)}
.retry-cell.good{outline:3px solid #35ea86;outline-offset:-3px}
.retry-cell.bad{outline:3px solid #ff6f6f;outline-offset:-3px}
.retry-piece{line-height:1;pointer-events:none}
.retry-piece.w{color:#fffdf8;-webkit-text-stroke:1px #1b211d}
.retry-piece.b{color:#141a16}
.retry-msg{font:500 10.5px/1.4 var(--font-ui);color:var(--dim);min-height:14px}
.retry-msg.good{color:var(--acc)}
.retry-msg.bad{color:var(--ink-bad)}
.safe-card .card-actions{flex-wrap:wrap}
.safe-board .retry-cell{cursor:default}
.rfretry{all:unset;box-sizing:border-box;flex:none;padding:2px 6px;border-radius:5px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer}
.rfretry:hover{border-color:var(--acc);color:var(--acc);background:var(--acc-dim)}
.rfretry:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.drill-forecast{display:grid;gap:4px;margin:0 0 7px}
.drill-forecast-bars{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;align-items:end;height:30px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.drill-forecast-col{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;height:100%;min-width:0}
.drill-forecast-col b{font:600 8px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.drill-forecast-col i{display:block;width:100%;max-width:16px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0;transform-origin:50% 100%;transition:transform .16s ease-out}
.drill-forecast-col[data-today="1"] i{background:var(--ink-2)}
.drill-forecast-col.zero b{color:var(--dim-2);font-weight:500}
.drill-forecast-col.zero i{background:var(--line-strong)}
.drill-forecast-caption{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font:600 8px/1.3 var(--font-mono);color:var(--dim-2);text-transform:lowercase}
.drill-forecast-caption b{color:var(--acc)}
@media (prefers-reduced-motion: reduce){.drill-forecast-col i{transition:none}}
.review-tip{margin:7px 0 0;padding-left:7px;border-left:2px solid var(--acc);font:500 11.5px/1.4 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
.review-tip[hidden]{display:none}
.review-flags{display:flex;flex-direction:column;gap:3px;margin-top:9px}
.review-flags:empty{display:none}
.rfrow{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;padding:4px 0;border-top:1px solid var(--line);font:500 11px/1.3 var(--font-ui);color:var(--ink-2);min-width:0}
.rfrow:first-child{border-top:0}
.rfrow .rfn{flex:none;min-width:24px;color:var(--dim);font-variant-numeric:tabular-nums}
.rfrow .rfs{flex:none;color:var(--ink);font-weight:700}
.rfrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase}
.rfrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.rfrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.rfrow .rfc{flex:none;color:var(--ink-bad);font-variant-numeric:tabular-nums}
.rfrow .rfb{margin-left:auto;min-width:0;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rfrow .rfw{flex-basis:100%;padding-left:30px;color:var(--dim);font:500 10.5px/1.4 var(--font-ui);overflow-wrap:anywhere}
.opening-leak{all:unset;display:block;box-sizing:border-box;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:4px}
.opening-leak:last-child{border-bottom:0}
.opening-leak:hover{background:var(--acc-dim)}
.opening-leak:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-leak[aria-current="true"]{background:var(--acc-dim)}
.opening-leak .ol-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-leak .ol-top b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap}
.opening-leak i{display:block;margin-top:2px;font:500 11px/1.4 var(--font-ui);font-style:normal;color:var(--dim);overflow-wrap:anywhere}
.hour-cap{margin-left:0}
.hour-strip{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;align-items:end;height:42px;margin:0 0 8px;padding:0 2px;border-bottom:1px solid var(--line)}
.hour-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;gap:2px;min-width:0}
.hour-cell i{display:block;width:100%;max-width:32px;background:var(--acc);border-radius:1px 1px 0 0;min-height:1px}
.hour-cell.empty i{background:var(--line-strong)}
.hour-cell span{font:600 8px/1 var(--font-mono);color:var(--dim-2);white-space:nowrap;letter-spacing:-.02em}
.rating-card{margin:0;padding:0}
.rating-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.rating-head span{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-head b{font:600 11px/1.4 var(--font-mono);color:var(--acc)}
.rating-path{height:58px;margin:1px 0 0}
.rating-svg{display:block;width:100%;height:58px}
.rating-svg .grid{stroke:var(--line-strong);stroke-width:.5;opacity:.65}
.rating-svg .line{fill:none;stroke:var(--acc);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.rating-svg .dot{fill:var(--acc)}
.rating-svg .peak{fill:var(--warn)}
.rating-meta{display:flex;justify-content:space-between;gap:5px;font:500 8px/1.4 var(--font-mono);color:var(--dim-2);letter-spacing:.01em}
.rating-meta b{color:var(--ink-2);font-weight:600}
.rating-path .empty{font:500 9px/58px var(--font-ui);color:var(--dim-2);text-align:center}
.rating-svg .point{fill:var(--dim-2);opacity:.7}
.rating-pace{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 7px;margin-top:7px;padding-top:7px;border-top:1px solid var(--line);font:500 9px/1.4 var(--font-ui);color:var(--dim-2)}
.rating-pace .rp-k{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-pace b{font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc)}
.rating-pace b.down{color:var(--ink-bad)}
.rating-pace b.flat{color:var(--ink-warn)}
.rating-pace .rp-note{flex:1 1 100%;min-width:0}
.side-list{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:7px 0 2px}
.opening-colors{display:grid;gap:2px;margin:4px 0 8px}
.side-row{display:grid;gap:1px;padding:5px 7px;border:1px solid var(--line);background:var(--card);font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.side-row span{font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.side-row b{font:600 11px/1.4 var(--font-mono);color:var(--ink-2)}
.side-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.stats-filter{display:flex;gap:6px;padding:0 0 7px}
.stats-filter label{display:flex;align-items:center;gap:4px;flex:1;min-width:0;font:700 8px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.stats-filter select{min-width:0;flex:1;padding:3px 4px;border-radius:5px;border:1px solid var(--line);background:var(--bg-hi);color:var(--ink-2);font:11px/1.2 var(--font-mono)}
.chart-cap{display:flex;justify-content:space-between;gap:8px;margin:0 0 6px 42px;
  font:600 9px/1.2 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.chart-wrap{display:grid;grid-template-columns:34px minmax(0,1fr);gap:7px;align-items:stretch}
.chart-y{display:flex;flex-direction:column;justify-content:space-between;padding:1px 0;
  font:600 9px/1 var(--font-mono);color:var(--dim-2);text-align:right;font-variant-numeric:tabular-nums}
.chart{display:flex;align-items:flex-end;gap:4px;height:88px;padding:8px 0 0;margin:0;
  border-bottom:1px solid var(--line-strong)}
.bar{flex:1 1 0;min-width:3px;border-radius:2px 2px 0 0;background:var(--dim-2);opacity:1}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong)}
.chart-x{display:flex;justify-content:space-between;margin:5px 0 7px 41px;
  font:600 9px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}

/* Stats summary: three numbers on one flat strip. They answer the common
   question before the charts, and leave the detail rows for context. */
.stats-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 9px;
  border:1px solid var(--line);border-radius:10px;background:var(--card)}
.stats-sum div{min-width:0;padding:9px 10px 8px;border-right:1px solid var(--line)}
.stats-sum div:last-child{border-right:0}
.stats-sum b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font:700 21px/1.15 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);
  letter-spacing:.12em;text-transform:lowercase;color:var(--dim)}
.stats-record{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 1px 9px;font:500 10px/1.4 var(--font-mono);color:var(--dim-2)}
.stats-record b{font-weight:600;color:var(--ink-2)}

/* Spread: six fixed loss bands. A taller bar is more games, so consistency
   reads as one tall centre and tilt reads as a long tail to the right. */
.spread-cap{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 0 6px;font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;
  text-transform:lowercase;color:var(--dim-2)}
.spread-cap b{font:600 9.5px/1.3 var(--font-mono);letter-spacing:0;text-transform:none;color:var(--acc)}
.spread-cap b.bad{color:var(--ink-bad)}
.spread-cap b.even{color:var(--dim)}
.spread-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.spread-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.spread-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.spread-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.spread-cell.zero b{color:var(--dim-2);font-weight:500}
.spread-cell.zero i{background:var(--line-strong)}
.spread-axis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Length: three bands, score up the bar. A short game that scores well says
   the opening is fine; a long game that scores well says the endgame is. */
.length-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.length-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.length-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.length-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.length-cell.zero b{color:var(--dim-2);font-weight:500}
.length-cell.zero i{background:var(--line-strong)}
.length-axis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Blocks: four five-game slices. A tall bar is a strong block, so a top-heavy
   left side and a short right side show a night that faded. Fixed slots keep
   the shape stable; a short block says how many games it holds. */
.block-chart{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.block-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.block-cell b{font:600 9.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.block-cell i{display:block;width:100%;max-width:38px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.block-cell.partial b{color:var(--dim)}
.block-cell.partial i{background:var(--dim-2)}
.block-cell.zero b{color:var(--dim-2);font-weight:500}
/* Level check: five fixed bands of play above or below the account rating. */
.level-chart{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.level-chart .block-cell b{font-size:10px}
/* Rivals: score by opponent strength against the account rating. */
.rival-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.rival-chart .block-cell b{font-size:10px}
.block-cell.zero i{background:var(--line-strong)}
.block-axis{display:flex;justify-content:space-between;margin:5px 0 0;
  font:600 8px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.session-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.session-chart .block-cell i{max-width:30px}

/* Next study: one action, not another table. The accent edge makes it the
   first thing the eye lands on after the summary. Flat surface, no shadow. */
.next{display:flex;align-items:center;gap:12px;margin:0 0 10px;padding:11px 12px 11px 14px;
  border:1px solid var(--line-strong);border-left:3px solid var(--acc);border-radius:8px;
  background:var(--card)}
.next-main{flex:1 1 auto;min-width:0}
.next-kicker{display:block;font:800 9px/1.2 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--acc)}
.next-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:4px;
  font:700 18px/1.15 var(--font-mono);letter-spacing:-.01em;color:var(--ink)}
.next-meta{display:block;margin-top:3px;font:500 10.5px/1.35 var(--font-ui);color:var(--dim)}
.next-act{all:unset;flex:none;padding:8px 11px;border-radius:6px;cursor:pointer;text-align:center;
  border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);
  font:800 9px/1 var(--font-ui);letter-spacing:.07em;text-transform:lowercase}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}
.next[data-state="empty"]{border-left-color:var(--line-strong)}
.next[data-state="empty"] .next-kicker{color:var(--dim-2)}
.filter-line{display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin:-2px 0 10px;padding:5px 2px 6px;border-bottom:1px solid var(--line);
  font:600 9.5px/1.3 var(--font-ui);color:var(--dim)}
.filter-line[hidden]{display:none}
.filter-line b{color:var(--acc-2);font-family:var(--font-mono);font-weight:600}
.filter-clear{all:unset;flex:none;padding:3px 6px;border-radius:4px;cursor:pointer;
  color:var(--acc-2);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.filter-clear:hover,.filter-clear:focus-visible{background:var(--acc-dim)}
.doctor-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:7px 0 3px;padding:5px 7px;border-radius:5px;background:rgba(255,255,255,.025);
  font:600 9.5px/1.35 var(--font-ui);color:var(--dim)}
.doctor-line[hidden]{display:none}
.doctor-line[data-state="ok"]{color:var(--acc)}
.doctor-line[data-state="warn"]{color:var(--ink-warn)}
.doctor-line[data-state="bad"]{color:var(--ink-bad)}
.card-s[data-state="checking"]{display:inline-flex;align-items:center;gap:5px;color:var(--info)}
.card-s[data-state="checking"]::before{content:'';width:8px;height:8px;border-radius:50%;
  border:1.5px solid color-mix(in srgb,var(--info) 35%,transparent);border-top-color:var(--info);
  animation:nt-spin .8s linear infinite}
.card-s[data-state="ok"]{color:var(--acc)}
.card-s[data-state="warn"]{color:var(--ink-warn)}
.card-s[data-state="bad"]{color:var(--ink-bad)}
.card.clock-card[data-state="watch"] .card-s{color:var(--ink-warn)}
.card.clock-card[data-state="low"] .card-s{color:var(--ink-bad)}
.card.clock-card[data-state="low"]::before{background:var(--bad)}
@keyframes nt-spin{to{transform:rotate(360deg)}}

/* A 360 px screen is a real target, not a squeezed desktop. The panel keeps a
   16 px gutter and the action moves under the label instead of overflowing. */
@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:10px}
  .head{padding:12px 10px 10px;gap:7px}
  .chips{padding:0 10px 10px;gap:5px}
  .chip{padding:5px 8px;font-size:9.5px}
  .views{padding:12px 10px 14px}
  .stats-sum div{padding:9px 7px 8px}
  .stats-sum b{font-size:20px}
  .stats-sum span{font-size:7.5px;letter-spacing:.08em}
  .verdict-h b{font-size:17px}
  .verdict-f b{font-size:12px}
  .block-cell b{font-size:9px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%;padding:9px 10px}
  .card{padding:11px 10px 12px}
  .foot{padding:8px 10px}
  .foot > span:first-child{white-space:nowrap}
  .foot .made{font-size:9px;letter-spacing:.02em;white-space:nowrap}
  .opening-row{grid-template-columns:minmax(0,1fr) auto;gap:3px 8px}
  .opening-row i{grid-column:1 / -1}
}

/* Paper is the default study surface: warm stock, dark ink, one deep green.
   The six dark skins stay available in Tune. No gradient and no shadow. */
.panel[data-theme="paper"]{
  --acc:#246b46;--acc-2:#1b5537;
  --line:#ddd5c5;--line-strong:#b9ad97;
  --ink:#1c241f;--ink-2:#3b463f;--dim:#58645c;--dim-2:#626e66;
  --warn:#7a4f00;--bad:#a32626;--info:#0b5a80;
  --ink-warn:color-mix(in srgb,var(--warn) 70%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 78%,var(--ink));
  --ink-on-acc:#fbf8f1;
  --card:#fbf8f1;--bg-hi:#f7f2e8;--bg-lo:#f2ede2;
  --surface-2:#f5f0e4;--surface-3:#ece5d7;--track:#e2dacb;
  --verdict-white:#fbf8f1;--verdict-black:#1b211d;
  --font-ui:Georgia,'Times New Roman',serif;
  --font-display:Georgia,'Times New Roman',serif;
  color-scheme:light;
  background:var(--bg-lo);
}
.panel[data-theme="paper"] .title{letter-spacing:.04em}
.panel[data-theme="paper"] .sub{letter-spacing:.04em}
.panel[data-theme="paper"] .head::after{background:var(--line)}
.panel[data-theme="paper"] .tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.panel[data-theme="paper"] .tabs{background:#f7f2e8;border-color:var(--line)}
.panel[data-theme="paper"] .tab:hover{background:var(--acc-dim);color:var(--acc-2)}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.panel[data-theme="paper"] .txtbtn{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .race-line{background:#e2dacb}
.panel[data-theme="paper"] .band{background:#f7f2e8}
.panel[data-theme="paper"] .band-bar{background:#e2dacb}
.panel[data-theme="paper"] .seg button{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:#ece5d7;border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .theme{border-color:var(--line-strong)}
.panel[data-theme="paper"] .th-paper i{background:#f2ede2;border-right:1px solid #ddd5c5}
.panel[data-theme="paper"] .card,
.panel[data-theme="paper"] .verdict,
.panel[data-theme="paper"] .stats-sum,
.panel[data-theme="paper"] .next{background:var(--card)}
.panel[data-theme="paper"] .row,
.panel[data-theme="paper"] .set,
.panel[data-theme="paper"] .info-row{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .opening-row:hover,
.panel[data-theme="paper"] .opening-row[aria-current="true"]{background:var(--acc-dim)}
.panel[data-theme="paper"] .filter-line{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .doctor-line{background:#f5f0e4}
.panel[data-theme="paper"] .card-actions .act{background:#fbf8f1;border-color:var(--line-strong)}
.panel[data-theme="paper"] .rfretry{background:#fbf8f1;border-color:var(--line-strong)}
.panel[data-theme="paper"] .retry-msg.bad{color:var(--bad)}
.panel[data-theme="paper"] .stats-sum div{border-color:var(--line)}
.panel[data-theme="paper"] .stats-record{color:var(--dim)}
.panel[data-theme="paper"] .size-hint{background:#1c241f;color:#fbf8f1;border-color:#3b463f}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-f{color:var(--dim)}

@media (max-width:380px){
  .verdict-f{flex-wrap:wrap}
  .verdict-f b{margin-left:0}
}

/* 1.141 UI pass: a calm scoresheet HUD. One accent, a four-step surface
   ladder, hairline borders, bigger labels and one primary action per view.
   Flat surfaces, no shadow. */
.panel,.panel[data-theme="carbon"]{
  --acc:#7fd48a;--acc-2:#a9e6b0;
  --acc-dim:color-mix(in srgb,var(--acc) 13%,transparent);
  --line:#22322a;--line-strong:#36493f;
  --ink:#f2f8f3;--ink-2:#cfe0d5;--dim:#9db0a4;--dim-2:#93a69a;
  --warn:#f2b84b;--bad:#ff7b72;--info:#6cc4f5;
  --ink-warn:color-mix(in srgb,var(--warn) 45%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 45%,var(--ink));
  --ink-on-acc:#07130c;
  --card:#131b16;--bg-hi:#121a15;--bg-lo:#0b110e;
  --surface-2:#1a241e;--surface-3:#080d0b;--track:#223029;
  --verdict-white:#f2efe4;--verdict-black:#0a0f0c;
  --font-ui:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;
  --font-display:"Bahnschrift","DIN Alternate","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;
  --font-mono:"Cascadia Mono","Cascadia Code",ui-monospace,SFMono-Regular,Consolas,monospace;
  width:400px;max-width:calc(100vw - 32px);border-radius:14px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13.5px/1.45 var(--font-ui);color:var(--ink);
}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#8ff0dd;--bg-hi:#0f1d1c;--bg-lo:#0a1514;--card:#101f1e;--surface-2:#162a28;--surface-3:#071110;--track:#1d3836;--line:#1f3a38;--line-strong:#2f5753;--ink:#eefaf7;--ink-2:#c9ece5;--dim:#93b3ae;--dim-2:#8aaba6}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#ffc09a;--bg-hi:#221512;--bg-lo:#160d0b;--card:#211512;--surface-2:#2c1c17;--surface-3:#100908;--track:#3a2620;--line:#3a2620;--line-strong:#573a30;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#b59c90;--dim-2:#ab9388}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#a5e4f7;--bg-hi:#0f1b23;--bg-lo:#0a1319;--card:#0f1c24;--surface-2:#152630;--surface-3:#070f14;--track:#1b3340;--line:#1c3441;--line-strong:#2b4f62;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#93aebb;--dim-2:#8aa5b2}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#d6c2ff;--bg-hi:#1a1424;--bg-lo:#120d1a;--card:#191323;--surface-2:#221a30;--surface-3:#0c0812;--track:#2d2340;--line:#2d2340;--line-strong:#463665;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#a99bb8;--dim-2:#a092b0}
.panel[data-theme="rgb"]{--card:#141019;--surface-2:#1c1624;--surface-3:#0a070e;--track:#2a2136;--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#a3a6bd;--dim-2:#9a9db4;--nt-hue-period:6s;animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite}

/* Header: mark, name, state, then the three window buttons. */
.head{padding:12px 14px 8px;gap:8px;align-items:center}
.head::after{display:none}
.mark{width:32px;height:32px;border-radius:10px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);color:var(--acc)}
.mark svg{width:19px;height:19px}
.mark .dot{width:8px;height:8px;right:-3px;top:-3px;outline:2px solid var(--bg-lo);background:var(--dim-2)}
.panel[data-state="running"] .mark .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .mark .dot{background:var(--warn)}
.panel[data-state="warn"] .mark .dot{background:var(--bad)}
.brand{min-width:0}
.title{font:700 14px/1.1 var(--font-display);letter-spacing:.05em;text-transform:lowercase;color:var(--ink)}
.sub{margin-top:3px;font:600 10px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc-2)}
.state-pill{flex:none;display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink-2);font:700 10px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;white-space:nowrap}
.state-pill::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--dim-2)}
.state-pill[data-state="running"]{color:var(--acc-2);border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.state-pill[data-state="running"]::before{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.state-pill[data-state="paused"]{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 30%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.state-pill[data-state="paused"]::before{background:var(--warn)}
.state-pill[data-state="warn"]{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 30%,transparent);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2))}
.state-pill[data-state="warn"]::before{background:var(--bad)}
.head:has(.upd:not([hidden])) .state-pill{display:none}
.txtbtn{min-width:0;height:28px;padding:0 9px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--ink);background:color-mix(in srgb,var(--acc) 10%,var(--surface-2));border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 26%,var(--line));background:color-mix(in srgb,var(--bad) 8%,var(--surface-2))}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 16%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 48%,transparent)}
.upd{height:24px;padding:0 8px;font-size:10px;border-radius:999px}
.upd span{font-size:9.5px;letter-spacing:.03em}

/* Mode bar: the Simple / Advanced switch sits in the header block. */
.mode-bar{display:flex;align-items:center;gap:10px;padding:0 14px 10px;border-bottom:1px solid var(--line)}
.mode-toggle{display:inline-flex;align-items:center;gap:7px;height:28px;padding:0 10px 0 8px;border-radius:999px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.mode-toggle:hover{color:var(--ink);border-color:var(--line-strong);background:color-mix(in srgb,var(--acc) 8%,var(--surface-2))}
.mode-toggle:active{transform:scale(.97)}
.mode-toggle .mode-k{color:color-mix(in srgb,currentColor 60%,transparent)}
.mode-toggle .mode-v{color:var(--ink-2)}
.mode-toggle[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.mode-toggle[aria-pressed="true"] .mode-v{color:var(--acc-2)}
.mode-track{position:relative;flex:none;width:28px;height:16px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .2s,border-color .2s}
.mode-track i{position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:var(--dim-2);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.mode-toggle[aria-pressed="true"] .mode-track{background:color-mix(in srgb,var(--acc) 22%,var(--track));border-color:color-mix(in srgb,var(--acc) 50%,transparent)}
.mode-toggle[aria-pressed="true"] .mode-track i{transform:translateX(12px);background:var(--acc)}
.mode-hint{flex:1 1 auto;min-width:0;text-align:right;font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.panel[data-mode="simple"] .mode-hint::after{content:'eval · best move · lines'}
.panel[data-mode="advanced"] .mode-hint::after{content:'every card and setting'}

/* Chips: one row of quiet pills. Only the primary action is a solid fill. */
.chips{display:flex;align-items:center;gap:6px;padding:0 14px 10px;flex-wrap:nowrap}
.chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong);background:color-mix(in srgb,var(--acc) 8%,var(--surface-2))}
.chip:active{transform:scale(.96)}
.chip .k{color:color-mix(in srgb,currentColor 60%,transparent);margin-right:0}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.chip.afk.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 40%,transparent)}
.chip.legit{cursor:default;color:var(--dim-2);border-style:solid;background:transparent}
.chip.legit::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--acc);opacity:.75;flex:none}
.chip.legit:hover{color:var(--dim-2);border-color:var(--line);background:transparent}
.chip.auto:not(.on){color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 34%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.chip-dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.chip.on .chip-dot{background:var(--acc)}
.chip.afk.on .chip-dot{background:var(--acc)}
.chip.auto:not(.on) .chip-dot{background:var(--warn)}
.pace{margin-left:auto;font:600 10px/1 var(--font-mono);letter-spacing:.02em;color:var(--dim-2);font-variant-numeric:tabular-nums;padding:4px 7px;border-radius:7px;background:var(--surface-3);border:1px solid var(--line);min-width:30px;text-align:center}

/* Rail: a segmented control with a thumb that slides on transform. */
.tabs{position:relative;flex:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:0 14px 12px;padding:3px;border:1px solid var(--line);border-radius:11px;background:var(--surface-3);overflow:hidden}
.tabs::after{content:'';position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px) / 4);border-radius:8px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 34%,transparent);transform:translateX(calc(var(--rail-index,0) * 100%));transition:transform .24s cubic-bezier(.2,.9,.25,1);pointer-events:none}
.tabs[data-index="0"]{--rail-index:0}
.tabs[data-index="1"]{--rail-index:1}
.tabs[data-index="2"]{--rail-index:2}
.tabs[data-index="3"]{--rail-index:3}
.tab{position:relative;z-index:1;padding:8px 4px;border:0;border-radius:8px;text-align:center;color:var(--dim);font:700 11px/1.2 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;background:transparent;transition:color .15s}
.tab:hover{color:var(--ink);background:transparent}
.tab[aria-selected="true"]{color:var(--acc-2);border-bottom-color:transparent}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}
.tab:active{transform:none}
.panel[data-mode="simple"] .tabs{grid-template-columns:1fr}
.panel[data-mode="simple"] .tabs::after{display:none}
.panel[data-mode="simple"] .tab[data-tab-btn="live"]{color:var(--acc-2);background:var(--acc-dim);border-radius:8px}

/* Views and cards: hairline borders, a quiet hover, no shadow. */
.views{padding:0 14px 14px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:8px}
.views::-webkit-scrollbar-thumb{background:var(--line-strong);border-radius:99px;border:2px solid var(--bg-lo)}
.views::-webkit-scrollbar-track{background:transparent}
.view-head{margin:0 2px 10px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.view-head span{font:700 11px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--acc-2)}
.view-head span::before{width:6px;height:6px;border-radius:2px;background:var(--acc)}
.view-head b{font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.card{position:relative;margin-bottom:10px;padding:12px 12px 13px;border-radius:12px;background:var(--card);border:1px solid var(--line);transition:border-color .18s}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{display:none}
.card-h{gap:4px 8px;margin-bottom:10px;align-items:baseline}
.card-t{font:700 11px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--ink)}
.card-s{font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 10px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}

/* Live: the move strip and the verdict card are the hero. */
.race-line{margin:0 14px}
.move-status{margin:0 0 10px;padding:8px 10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--line);font:600 11.5px/1.2 var(--font-ui);color:var(--dim);gap:8px}
.move-status b{font:700 12px/1.2 var(--font-ui);color:var(--ink)}
.move-status .move-detail{font:600 10.5px/1.2 var(--font-mono);color:var(--dim-2);font-variant-numeric:tabular-nums}
.move-dot{width:7px;height:7px}
.move-status[data-tone="you"]{border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.move-status[data-tone="you"] b{color:var(--acc-2)}
.move-status[data-tone="you"] .move-dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.move-status[data-tone="warn"]{border-color:color-mix(in srgb,var(--warn) 34%,transparent);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2))}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}

.verdict{gap:9px;margin:0 0 10px;padding:12px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.verdict-h{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:8px}
.verdict-h span{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:700 21px/1.05 var(--font-display);letter-spacing:.01em;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.verdict-h b.verdict-cp{font:700 15px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc-2)}
.verdict-bar{height:14px;border-radius:5px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{background:var(--verdict-white);transition:width .35s cubic-bezier(.2,.9,.25,1)}
.verdict-mid{width:2px;background:var(--acc);opacity:1;left:calc(50% - 1px)}
.verdict-ends{display:flex;justify-content:space-between;margin-top:-2px;font:700 9.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.verdict-f{font:600 12px/1.35 var(--font-ui);color:var(--ink-2)}
.verdict-x{padding-top:8px;border-top:1px solid var(--line);font:500 11.5px/1.4 var(--font-ui);color:var(--dim)}
.verdict-x[data-dup="true"]{display:none}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="loading"] .verdict-h b:first-of-type::before{content:'';display:inline-block;width:9px;height:9px;margin-right:7px;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--info) 35%,transparent);border-top-color:var(--info);animation:nt-spin .8s linear infinite;vertical-align:1px}
.verdict[data-state="loading"] .verdict-bar i{animation:nt-pulse 1.4s ease-in-out infinite}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}

.evalgraph{margin:0 0 10px;padding:10px 12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.eg-h span{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 12px/1 var(--font-mono);color:var(--acc-2)}
.eg-svg{height:54px}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;margin:0 0 10px;padding:12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.stat b{font:700 34px/1 var(--font-display);letter-spacing:-.01em;font-variant-numeric:tabular-nums;color:var(--ink)}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:24px;font-family:var(--font-mono);letter-spacing:-.02em}
.stat span{margin-top:7px;font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.sep{height:40px;background:var(--line)}

.band{margin:0 0 10px;padding:10px 12px;border-radius:12px;background:var(--card);border:1px solid var(--line);gap:6px}
.band-h{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 13px/1 var(--font-mono);color:var(--acc-2)}
.band-bar{height:6px;border-radius:99px;background:var(--track)}
.band-bar i{background:var(--acc);transition:transform .3s cubic-bezier(.2,.9,.25,1)}
.band-f{font:600 10px/1 var(--font-mono);color:var(--dim-2)}
.band-f b{color:var(--ink-2)}

.lines{gap:4px}
.line{gap:10px;font:12.5px/1.5 var(--font-mono);padding:5px 8px;border-radius:8px;background:var(--surface-3);border:1px solid transparent}
.line b{min-width:52px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 26%,transparent)}
.line:first-child b{color:var(--acc-2)}
.line span{color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{font:500 11.5px/1.45 var(--font-ui);color:var(--dim)}

.card-actions{gap:8px;padding:10px 0 0}
.card-actions .act{flex:1;min-height:30px;padding:7px 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1.2 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;transition:color .15s,background .15s,border-color .15s,transform .12s}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc-2);background:var(--acc-dim)}
.card-actions .act:active{transform:scale(.98)}

/* Rows and settings: label on the left, tabular value on the right. */
.rows{gap:0;margin-top:0}
.row{padding:6px 0;font:500 12px/1.4 var(--font-ui);color:var(--dim);gap:12px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.row b{font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc-2)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.info-row{padding:6px 0;font:500 12px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.info-row b{font:600 11.5px/1.45 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 55%,transparent)}
.info-row a:hover{color:var(--acc)}

.set{padding:6px 0;gap:10px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.set-lbl{font:500 12px/1.35 var(--font-ui);color:var(--ink-2)}
.set-lbl i{font-size:10px;color:var(--dim-2);letter-spacing:.01em;margin-top:1px}
.set-val{gap:8px}
.set-on{padding:3px 7px;border-radius:999px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 28%,transparent);font:700 9.5px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;color:var(--acc-2)}
.num{width:72px;height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--line);background:var(--surface-3);color:var(--ink);font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark;transition:border-color .15s,background .15s}
.num:hover{border-color:var(--line-strong)}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{box-sizing:border-box;width:40px;height:22px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{top:2px;left:2px;width:16px;height:16px;background:var(--dim-2);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 50%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(18px);background:var(--acc)}

.themes{display:grid;gap:8px;margin:2px 0 0}
.theme-tools{display:flex;gap:8px}
.theme-tools .theme-toggle{flex:1;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.theme-tools .theme-toggle:hover{color:var(--ink);border-color:var(--acc);background:var(--acc-dim)}
.theme-tools .theme-toggle:active{transform:scale(.98)}
.theme-row{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.theme{box-sizing:border-box;position:relative;height:28px;border-radius:8px;border:1px solid var(--line-strong);overflow:hidden;cursor:pointer;transition:transform .12s,border-color .15s}
.theme:hover{transform:translateY(-1px);border-color:var(--ink-2)}
.theme:active{transform:scale(.96)}
.theme[aria-pressed="true"]{outline:2px solid var(--acc);outline-offset:2px;border-color:var(--acc)}
.th-paper i{background:#f2ede2}
.th-carbon i{background:#7fd48a}
.th-aurora i{background:#3fe0c5}
.th-sunset i{background:#f59e6b}
.th-ice i{background:#67c9e8}
.th-violet i{background:#b79bf0}
.th-rgb i{background:hsl(var(--nt-hue,0) 88% 62%)}

/* Stats: summary, next study, charts and rows. */
.stats-sum{margin:0 0 10px;border-radius:12px;border:1px solid var(--line);background:var(--card);overflow:hidden}
.stats-sum div{padding:10px 12px}
.stats-sum b{font:700 22px/1.1 var(--font-display);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{margin-top:6px;font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim-2)}
.stats-record{margin:0 2px 10px;font:500 10.5px/1.4 var(--font-mono);color:var(--dim-2)}
.next{margin:0 0 10px;padding:12px 12px 12px 14px;border-radius:12px;border:1px solid var(--line-strong);border-left:3px solid var(--acc);background:var(--card);gap:12px}
.next-kicker{font:700 10px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--acc-2)}
.next-name{margin-top:4px;font:700 18px/1.15 var(--font-display);color:var(--ink)}
.next-meta{margin-top:4px;font:500 11px/1.35 var(--font-ui);color:var(--dim)}
.next-act{box-sizing:border-box;min-height:34px;padding:8px 12px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);font:700 10.5px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;transition:background .15s,border-color .15s,transform .12s}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:active{transform:scale(.98)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}
.next[data-state="loading"] .next-name{color:var(--dim)}
.next[data-state="loading"] .next-kicker::after{content:'';display:inline-block;width:8px;height:8px;margin-left:6px;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--acc) 35%,transparent);border-top-color:var(--acc);animation:nt-spin .8s linear infinite;vertical-align:0}

.chart-cap,.chart-x,.block-axis,.spread-axis,.length-axis{font-size:10px;color:var(--dim-2)}
.chart-y{font-size:10px}
.chart{height:88px;border-bottom:1px solid var(--line-strong)}
.bar{border-radius:3px 3px 0 0}
.spread-cap{font-size:10.5px;color:var(--dim-2)}
.spread-cap b{font-size:11px}
.spread-cell b,.length-cell b,.block-cell b{font-size:10px}
.hour-cell span{font-size:9px}
.opening-row{font-size:11px;padding:5px 4px;border-radius:6px}
.opening-row b{font-size:11px}
.opening-row i{font-size:9.5px}
.worst-row{font-size:11.5px;padding:6px 4px;border-radius:6px}
.worst-row .wr-head b{font-size:11.5px}
.worst-row .wr-meta{font-size:10.5px}
.drill-row{font-size:11.5px;padding:6px 4px}
.drill-title{font-size:11.5px}
.drill-detail{font-size:11px}
.side-row{font-size:11px;padding:6px 8px;border-radius:9px}
.side-row b{font-size:12px}
.rating-head span{font-size:10px}
.rating-head b{font-size:12px}
.rating-meta{font-size:10px}
.rating-pace{font-size:10px}
.rating-pace b{font-size:11px}
.review-tip{font-size:12px}
.rfrow{font-size:11.5px}
.rfrow .rfw{font-size:11px}
.opening-leak{padding:6px 4px;border-radius:6px}
.opening-leak .ol-top{font-size:11px}
.opening-leak .ol-top b{font-size:11px}
.opening-leak i{font-size:11.5px}
.mlrow{padding:4px 0}
.mlrow b{font-size:10px}
.mlrow .msan{font-size:12px}
.mlrow .mop{font-size:10px}
.mlrow .mq{font-size:9px;padding:2px 6px}
.mlrow .mcp{font-size:10px}
.mlacc-row{font-size:11px}
.mlacc-row b{font-size:11px}
.mlsum{font-size:10.5px}
.mlsum[data-state="playing"],.mlsum[data-state="next"],.mlsum[data-state="saved"]{color:var(--acc-2)}
.mlsum[data-state="paused"]{color:var(--ink-warn)}
.mlsum[data-state="played"]{color:var(--ink-2)}
.upd-note{font-size:11px;line-height:1.45}
.doctor-line{font-size:10.5px}
.kbd{font-size:10px;padding:2px 6px;border-bottom-width:2px}

/* Bottom dock: the last two events, then the status line and the credit.
   The warning wraps to its own row so it never fights the credit. */
.history{padding:5px 14px 4px;border-top:1px solid var(--line);background:var(--surface-3);font:500 10px/1.4 var(--font-mono);color:var(--dim-2);gap:2px}
.history[hidden]{display:none}
.history span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history b{color:var(--dim);font-weight:600;margin-right:6px}
.foot{display:flex;align-items:center;flex-wrap:wrap;gap:3px 8px;padding:8px 22px 8px 14px;border-top:1px solid var(--line);background:var(--surface-3);font:600 10px/1.3 var(--font-mono);letter-spacing:.01em;text-transform:lowercase;color:var(--dim-2)}
.foot > span:first-child{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foot .made{flex:none;white-space:nowrap;font:600 10px/1.3 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.foot .warnline{flex:1 1 100%;order:3;min-width:0;text-align:left;white-space:normal;overflow:visible;font:600 10px/1.35 var(--font-ui);color:var(--ink-warn)}
.foot .warnline:empty{display:none}
.resize{width:18px;height:18px;right:2px;bottom:2px;opacity:.7}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc)}

/* Paper: the same layout on warm stock with dark ink. */
.panel[data-theme="paper"] .mode-toggle{background:var(--surface-2);border-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .mode-toggle:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"]{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-v{color:var(--acc)}
.panel[data-theme="paper"] .mode-track{background:var(--track);border-color:var(--line-strong)}
.panel[data-theme="paper"] .mode-track i{background:#8f998f}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-track{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .mode-toggle[aria-pressed="true"] .mode-track i{background:var(--acc)}
.panel[data-theme="paper"] .mode-hint{color:var(--dim)}
.panel[data-theme="paper"] .state-pill{background:var(--surface-2);border-color:var(--line);color:var(--ink-2)}
.panel[data-theme="paper"] .state-pill[data-state="running"]{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .state-pill[data-state="paused"]{color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--warn) 34%,var(--line))}
.panel[data-theme="paper"] .state-pill[data-state="warn"]{color:var(--ink-bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 34%,var(--line))}
.panel[data-theme="paper"] .txtbtn{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .txtbtn:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .txtbtn.stop{color:var(--ink-bad);background:color-mix(in srgb,var(--bad) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--bad) 30%,var(--line))}
.panel[data-theme="paper"] .chip{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .chip:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.legit{background:transparent;color:var(--dim-2);border-color:var(--line)}
.panel[data-theme="paper"] .chip.legit::before{background:var(--acc)}
.panel[data-theme="paper"] .chip.auto:not(.on){color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 8%,var(--surface-2));border-color:color-mix(in srgb,var(--warn) 40%,var(--line))}
.panel[data-theme="paper"] .pace{background:var(--surface-2);border-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .tabs{background:var(--surface-3);border-color:var(--line)}
.panel[data-theme="paper"] .tabs::after{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .tab{padding:8px 4px;font-size:11px;letter-spacing:.03em}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc)}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:var(--track);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .set-on{background:var(--acc-dim);border-color:var(--line-strong);color:var(--acc)}
.panel[data-theme="paper"] .theme-tools .theme-toggle{background:var(--surface-2);border-color:var(--line-strong);color:var(--ink-2)}
.panel[data-theme="paper"] .theme-tools .theme-toggle:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .card-actions .act{background:var(--surface-2);border-color:var(--line-strong)}
.panel[data-theme="paper"] .card-actions .act:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .line{background:var(--surface-3)}
.panel[data-theme="paper"] .line:first-child{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .move-status{background:var(--surface-2)}
.panel[data-theme="paper"] .move-status[data-tone="you"]{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .history{background:var(--surface-3);border-top-color:var(--line);color:var(--dim)}
.panel[data-theme="paper"] .history b{color:var(--dim-2)}
.panel[data-theme="paper"] .foot{background:var(--surface-3)}
.panel[data-theme="paper"] .verdict-bar{border-color:var(--line-strong)}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-h b.verdict-cp{color:var(--acc)}
.panel[data-theme="paper"] .verdict-f{color:var(--ink-2)}
.panel[data-theme="paper"] .verdict-x{color:var(--dim)}
.panel[data-theme="paper"] .next[data-state="loading"] .next-name{color:var(--dim)}

/* 1.142: the confidence line under the engine lines. It sits in the Lines
   card, so Simple and Advanced both show it. */
.conf{margin:7px 0 0;font:600 10.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.conf[data-state="ready"]{color:var(--ink-2)}
.conf[data-state="clear"]{color:var(--acc-2)}
.panel[data-theme="paper"] .conf{color:var(--dim)}
.panel[data-theme="paper"] .conf[data-state="ready"]{color:var(--ink-2)}
.panel[data-theme="paper"] .conf[data-state="clear"]{color:var(--acc)}

/* 1.143: the win, draw and loss chances line under the confidence line. */
.wdl{margin:4px 0 0;font:600 10.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.wdl[data-state="ready"]{color:var(--ink-2)}
.panel[data-theme="paper"] .wdl{color:var(--dim)}
.panel[data-theme="paper"] .wdl[data-state="ready"]{color:var(--ink-2)}

/* 1.151: the opening tree and the mistake squares heatmap. */
.tree-line{margin:4px 0 2px;font:600 11px/1.45 var(--font-mono);color:var(--ink-2);overflow-wrap:anywhere}
.tree-bar{display:flex;align-items:center;gap:6px;margin:7px 0 2px;flex-wrap:wrap}
.tree-bar .act{flex:0 0 auto;min-height:26px;padding:4px 9px;border-radius:7px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 9px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;cursor:pointer}
.tree-bar .act:hover{border-color:var(--acc);color:var(--acc)}
.tree-bar .act:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.tree-bar .act[disabled]{opacity:.4;cursor:default}
.tree-bar .act[disabled]:hover{border-color:var(--line-strong);color:var(--ink-2)}
.tree-hint{font:500 9.5px/1.4 var(--font-ui);color:var(--dim-2)}
.tree-moves{display:flex;flex-direction:column;margin-top:4px}
.tree-move{all:unset;display:grid;grid-template-columns:minmax(42px,auto) auto minmax(0,1fr);gap:8px;align-items:baseline;padding:5px 3px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:5px}
.tree-move:last-child{border-bottom:0}
.tree-move:hover{background:var(--acc-dim)}
.tree-move:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.tree-move span{font:600 12px/1.45 var(--font-mono);color:var(--ink)}
.tree-move b{font:600 10.5px/1.45 var(--font-mono);color:var(--ink-2)}
.tree-move b.good{color:var(--acc)}
.tree-move b.bad{color:var(--ink-bad)}
.tree-move i{font:600 9.5px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2);text-align:right}
.heat-grid{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;width:min(196px,100%);margin:7px auto 6px;padding:3px;border:1px solid var(--line);border-radius:7px;background:var(--surface-2)}
.heat-cell{display:flex;align-items:center;justify-content:center;aspect-ratio:1/1;border-radius:3px;font:600 9px/1 var(--font-mono);user-select:none}
.heat-cell.light{background:#e9e2d0;color:#2a2a22}
.heat-cell.dark{background:#6f8f5f;color:#fff}
.heat-cell.h1.light{background:#e6cf9a}
.heat-cell.h2.light{background:#e2ac5c}
.heat-cell.h3.light{background:#d98a35}
.heat-cell.h1.dark{background:#8a9a58}
.heat-cell.h2.dark{background:#b08838}
.heat-cell.h3.dark{background:#c2661f}
.heat-list{display:flex;flex-direction:column}
.heat-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:baseline;padding:4px 2px;border-bottom:1px solid var(--line);font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.heat-row:last-child{border-bottom:0}
.heat-row span{font:600 11.5px/1.45 var(--font-mono);color:var(--ink-2)}
.heat-row b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2)}
.heat-row i{font:600 9.5px/1.45 var(--font-mono);font-style:normal;color:var(--dim-2)}
.panel[data-theme="paper"] .tree-move:hover{background:var(--acc-dim)}

/* 1.152: the book check move buttons. */
.book-options{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}
.book-options[hidden]{display:none}
.book-option{all:unset;box-sizing:border-box;flex:1 1 0;min-width:64px;min-height:32px;display:flex;align-items:center;justify-content:center;padding:5px 10px;border:1px solid var(--line-strong);border-radius:7px;background:var(--surface-2);color:var(--ink);font:600 12px/1.2 var(--font-mono);cursor:pointer;text-align:center}
.book-option:not([disabled]):hover{border-color:var(--acc);color:var(--acc)}
.book-option:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.book-option[disabled]{opacity:.55;cursor:default}
.book-option.good{border-color:var(--acc);color:var(--acc);opacity:1}
.book-option.bad{border-color:var(--ink-bad);color:var(--ink-bad);opacity:1}
.panel[data-theme="paper"] .book-option.bad{border-color:var(--bad);color:var(--bad)}

/* 1.153: book exit rows keep a long opening name on one line. */
.exit-row span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* 1.153 UI pass: Simple is truly simple and every screen gets a readable
   type floor. Simple keeps the move strip, the verdict, the eval and best
   move hero and the Lines card; the tab rail, the log dock, the AFK chip and
   the copy row stay in Advanced. Labels never drop below 11 px and body rows
   sit at 12 px. Flat surfaces, no shadow. */
.panel[data-mode="simple"] .tabs,
.panel[data-mode="simple"] .chip.afk,
.panel[data-mode="simple"] .history,
.panel[data-mode="simple"] .v-live .card-actions{display:none}
.card-t{font-size:12px}
.card-s{font-size:11px}
.card-age{font-size:11px}
.view-head span{font-size:12px}
.view-head b{font-size:11px}
.move-status{font-size:12px}
.move-status b{font-size:12.5px}
.move-status .move-detail{font-size:11px}
.verdict-h span{font-size:11px}
.verdict-h b{font-size:23px}
.verdict-h b.verdict-cp{font-size:16px}
.verdict-bar{height:16px}
.verdict-ends{font-size:11px}
.verdict-f{font-size:12.5px}
.verdict-x{font-size:12px}
.eg-h span{font-size:11px}
.stat b{font-size:36px}
.stat b.mid{font-size:26px}
.stat span{font-size:11px}
.band-h{font-size:11px}
.band-f{font-size:11px}
.line{font-size:13px}
.empty{font-size:12px}
.row{font-size:12.5px}
.row b{font-size:12.5px;min-width:0;overflow-wrap:anywhere;text-align:right}
.info-row{font-size:12.5px}
.info-row b{font-size:12px}
.set{padding:4px 0}
.set-lbl{font-size:12.5px}
.set-lbl i{font-size:11px}
.set-on{font-size:10.5px}
.num{height:32px}
.sw{width:42px;height:24px}
.sw::after{width:18px;height:18px}
.sw[aria-checked="true"]::after{transform:translateX(20px)}
.theme{height:30px}
.theme-tools .theme-toggle{height:32px}
.chip{height:28px;font-size:11px}
.txtbtn{height:30px;font-size:11px}
.tab{font-size:12px}
.mode-hint{font-size:10.5px}
.pace{font-size:11px}
.card-actions .act{min-height:32px;font-size:11px}
.next-kicker{font-size:11px}
.next-meta{font-size:12px}
.next-act{min-height:36px;font-size:11px}
.stats-sum span{font-size:11px}
.stats-record{font-size:11px}
.spread-cap{font-size:11px}
.spread-cap b{font-size:12px}
.chart-cap,.chart-x,.block-axis,.spread-axis,.length-axis{font-size:11px}
.chart-y{font-size:11px}
.spread-cell b,.length-cell b,.block-cell b{font-size:11px}
.hour-cell span{font-size:10px}
.opening-row{font-size:11.5px}
.opening-row b{font-size:11.5px}
.opening-row i{font-size:10.5px}
.opening-cap{font-size:10.5px}
.opening-sort{font-size:10.5px;min-height:24px}
.side-row{font-size:11.5px}
.side-row span{font-size:10.5px}
.side-row i{font-size:10.5px}
.stats-filter label{font-size:10.5px}
.stats-filter select{font-size:12px;min-height:28px}
.rating-head span{font-size:11px}
.rating-meta{font-size:10.5px}
.rating-pace{font-size:11px}
.rating-pace .rp-k{font-size:10.5px}
.drill-row{font-size:12px}
.drill-title{font-size:12px}
.drill-detail{font-size:11.5px}
.drill-meta{font-size:10.5px}
.drill-btn{font-size:10.5px;min-height:26px}
.drill-forecast-col b{font-size:10px}
.drill-forecast-caption{font-size:10px}
.mlrow b{font-size:11px}
.mlrow .mop{font-size:11px}
.mlrow .mq{font-size:10px}
.mlrow .mcp{font-size:11px}
.mlacc-row{font-size:11.5px}
.mlacc-row b{font-size:11.5px}
.mlsum{font-size:11.5px}
.conf,.wdl{font-size:11px}
.foot{font-size:11px}
.history{font-size:11px}
.foot .made{font-size:11px}
.kbd{font-size:10.5px}
.upd span{font-size:10.5px}
.upd-note{font-size:11.5px}
.doctor-line{font-size:11.5px}
.tree-hint{font-size:10.5px}
.tree-move b{font-size:11px}
.tree-move i{font-size:10.5px}
.tree-bar .act{font-size:10.5px;min-height:28px}
.heat-cell{font-size:10px}
.heat-row{font-size:11.5px}
.heat-row b{font-size:11px}
.heat-row i{font-size:10.5px}
.rfrow{font-size:12px}
.rfrow .mq{font-size:10px}
.opening-leak .ol-top{font-size:11.5px}
.opening-leak .ol-top b{font-size:11.5px}
.opening-leak i{font-size:12px}
.worst-row{font-size:12px}
.worst-row .wr-head b{font-size:12px}
.worst-row .wr-head span{font-size:11px}
.worst-row .wr-meta{font-size:11px}
.worst-row i{font-size:11px}
.retry-msg{font-size:11.5px}
.filter-line{font-size:11px}
.filter-clear{font-size:10.5px;min-height:24px}
.rfretry{font-size:10px;min-height:26px}
.book-option{min-height:34px}

/* Stats jump row: one quiet pill per group so a long report is easy to walk. */
.stats-nav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.stats-jump{all:unset;box-sizing:border-box;min-height:28px;display:inline-flex;align-items:center;padding:0 10px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink-2);font:700 11px/1 var(--font-ui);letter-spacing:.02em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.stats-jump:hover{color:var(--acc-2);border-color:var(--line-strong);background:var(--acc-dim)}
.stats-jump:active{transform:scale(.97)}
.stats-jump:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.panel[data-theme="paper"] .stats-jump{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .stats-jump:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}

/* A 390-440 px window is still a small screen: the state pill hides and the
   chips shrink so the row and the title keep their room. */
@media (max-width:440px){
  .state-pill{display:none}
  .head{padding:12px 12px 8px;gap:7px}
  .mode-bar{padding:0 12px 10px}
  .chips{padding:0 12px 10px;gap:4px}
  .chip{height:25px;padding:0 8px;font-size:10px;gap:4px}
  .pace{padding:3px 5px;font-size:9.5px;min-width:22px}
  .tabs{margin:0 12px 12px}
  .views{padding:0 12px 14px}
  .history{padding:5px 12px 4px}
  .foot{padding:8px 22px 8px 12px}
}

@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:12px}
  .head{padding:10px 10px 8px;gap:6px}
  .state-pill{display:none}
  .mark{width:28px;height:28px}
  .title{font-size:13px}
  .txtbtn{height:26px;padding:0 7px;font-size:10px}
  .mode-bar{padding:0 10px 8px;gap:8px}
  .mode-toggle{height:26px;padding:0 8px 0 6px;font-size:10px;gap:6px}
  .mode-track{width:26px;height:15px}
  .mode-track i{width:9px;height:9px}
  .mode-toggle[aria-pressed="true"] .mode-track i{transform:translateX(11px)}
  .mode-hint{font-size:9.5px}
  .chips{padding:0 10px 8px;gap:4px}
  .chip{height:24px;padding:0 8px;font-size:10px;gap:4px}
  .pace{padding:3px 5px;font-size:9.5px;min-width:22px}
  .tabs{margin:0 10px 10px}
  .views{padding:0 10px 12px}
  .card{padding:11px 10px 12px}
  .verdict{padding:11px 10px}
  .verdict-h b{font-size:18px}
  .stat b{font-size:30px}
  .stat b.mid{font-size:21px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%}
  .history{padding:5px 10px 4px}
  .foot{padding:8px 20px 8px 10px}
  .theme-row{gap:5px}
  .theme{height:26px}
}
`;
