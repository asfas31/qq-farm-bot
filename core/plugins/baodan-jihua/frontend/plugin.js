/** 爆单计划插件前端（餐厅活动页，宿主 PluginPanelHost 挂载）。 */
function readStorage(key) { try { const raw = window.localStorage.getItem(key); if (!raw) return ''; try { return JSON.parse(raw); } catch { return raw; } } catch { return ''; } }
function esc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function mount(el) {
  let disposed = false, state = null, busy = false, notice = '';
  const accountId = () => String(readStorage('current_account_id') || '');
  const token = () => String(readStorage('admin_token') || '');
  async function callApi(path, options) {
    const headers = { 'Content-Type': 'application/json' };
    if (accountId()) headers['x-account-id'] = accountId();
    if (token()) headers['x-admin-token'] = token();
    const res = await fetch(path, { ...(options || {}), headers });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.ok === false) throw new Error((body && (body.error || body.message)) || `请求失败 ${res.status}`);
    return body.data;
  }
  function rows() {
    if (!state) return '<p>加载中…</p>';
    if (!state.available) return '<p>活动未开启或账号未创建餐厅</p>';
    const free=(state.tracks||[]).find(t=>t.id===1)||{tiers:[]};
    return `<p>积分 ${state.points} · 计划等级 ${state.level} · 免费档可领 ${state.claimableFree}（进阶付费不买）</p>
      <ul>${free.tiers.slice(0,15).map(t=>`<li>${t.id}级（${t.threshold}积分）<span>${esc(t.reward)}${t.status===3?' · 已领取':t.status===2?' · 可领取':''}</span></li>`).join('')}</ul>`;
  }
  function render() {
    if (disposed) return;
    el.innerHTML = `<div class="rp-act"><div class="rp-head"><strong>爆单计划</strong>
      <span><button data-act="refresh" ${busy?'disabled':''}>刷新</button>
      <button data-act="tick" ${busy?'disabled':''}>立即领取免费奖励</button></span></div>
      ${notice?`<p class="rp-notice">${esc(notice)}</p>`:''}${rows()}</div>`;
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => void onClick(b.dataset.act)));
  }
  async function refresh() { try { state = await callApi('/api/activity/baodan-jihua'); } catch (e) { notice = e.message || '加载失败'; } render(); }
  async function onClick(act) {
    if (busy) return; busy = true; render();
    try {
      if (act === 'tick') { const r = await callApi('/api/activity/baodan-jihua/tick', { method: 'POST', body: '{}' }); notice = (r.actions || []).join('；') || '没有可领取的免费奖励'; state = r.state || state; }
      else await refresh();
    } catch (e) { notice = e.message || '操作失败'; } finally { busy = false; render(); }
  }
  render(); void refresh();
  return () => { disposed = true; el.innerHTML = ''; };
}
export default { mount };
