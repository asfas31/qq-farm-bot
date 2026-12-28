export {};
/**
 * 推送消息美化：把「标题 + 正文」渲染成三种格式
 *   - text     纯文本（兜底，所有渠道都能用）
 *   - markdown 精美卡片：QQ 官方机器人 msg_type=2 / 钉钉 markdown 使用
 *   - html     内联样式的 HTML 卡片：邮件、网页预览等支持 HTML 的场景
 *
 * 正文支持约定格式（现有通知都是这类写法，无需改调用方）：
 *   【小节标题】
 *   键：值   （短键值对会渲染成两列）
 *   - 列表项
 *   其他行按普通段落
 */

function pad2(n: number): string { return String(n).padStart(2, '0'); }

function nowText(): string {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function escapeHtml(input: any): string {
    return String(input ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function pickIcon(title: string): string {
    const t = String(title || '');
    if (/测试/.test(t)) return '🔔';
    if (/掉线|下线|离线|断开/.test(t)) return '🔴';
    if (/失效/.test(t)) return '⚠️';
    if (/上线|恢复|成功/.test(t)) return '✅';
    if (/安全|封禁|告警|失败/.test(t)) return '🛡️';
    if (/注册|新用户/.test(t)) return '👤';
    if (/免费领取|领取/.test(t)) return '🎁';
    if (/到期/.test(t)) return '⏰';
    if (/播报|日报|简报/.test(t)) return '📊';
    if (/扫码|二维码/.test(t)) return '📱';
    return '🔔';
}

interface ParsedSection {
    heading: string;
    rows: Array<{ label: string; value: string }>;
    bullets: string[];
    paragraphs: string[];
}

interface ParsedContent {
    intro: string[];
    sections: ParsedSection[];
}

function parseContent(content: string): ParsedContent {
    const intro: string[] = [];
    const sections: ParsedSection[] = [];
    let current: ParsedSection | null = null;
    const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const head = /^【(.+?)】\s*(.*)$/.exec(line) || /^\[(.+?)\]\s*(.*)$/.exec(line);
        if (head) {
            current = { heading: String(head[1]).trim(), rows: [], bullets: [], paragraphs: head[2] ? [String(head[2]).trim()] : [] };
            sections.push(current);
            continue;
        }
        const kv = /^([^\s：:]{1,14})[：:]\s*(.*)$/.exec(line);
        if (current) {
            if (kv && kv[2] && !line.startsWith('- ')) current.rows.push({ label: kv[1], value: kv[2].trim() });
            else if (line.startsWith('- ') || line.startsWith('• ')) current.bullets.push(line.slice(2).trim());
            else current.paragraphs.push(line);
        }
        else {
            if (kv && kv[2] && !line.startsWith('- ')) {
                current = { heading: '', rows: [{ label: kv[1], value: kv[2].trim() }], bullets: [], paragraphs: [] };
                sections.push(current);
            }
            else if (line.startsWith('- ') || line.startsWith('• ')) {
                current = { heading: '', rows: [], bullets: [line.slice(2).trim()], paragraphs: [] };
                sections.push(current);
            }
            else intro.push(line);
        }
    }
    return { intro, sections };
}

function mdInline(text: string): string {
    // 仅处理最基础的：避免用户内容里的换行破坏列表；QQ markdown 支持的加粗/链接保持原样
    return String(text ?? '').replace(/\n+/g, ' ').trim();
}

function buildMarkdown(title: string, parsed: ParsedContent, footer: string): string {
    const icon = pickIcon(title);
    const out: string[] = [];
    out.push(`# ${icon} ${mdInline(title)}`);
    if (parsed.intro.length) {
        out.push('');
        for (const p of parsed.intro) out.push(mdInline(p));
    }
    for (const sec of parsed.sections) {
        out.push('');
        if (sec.heading) out.push(`**${mdInline(sec.heading)}**`);
        for (const row of sec.rows) out.push(`- **${mdInline(row.label)}**：${mdInline(row.value)}`);
        for (const b of sec.bullets) out.push(`- ${mdInline(b)}`);
        for (const p of sec.paragraphs) out.push(mdInline(p));
    }
    out.push('');
    out.push(`> 🕒 ${nowText()} · ${footer}`);
    return out.join('\n').slice(0, 3900);
}

function buildHtml(title: string, parsed: ParsedContent, footer: string): string {
    const icon = pickIcon(title);
    const esc = escapeHtml;
    const parts: string[] = [];
    parts.push(`<div style="max-width:560px;margin:0 auto;padding:16px;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;">`);
    parts.push(`<div style="background:#ffffff;border:1px solid #e5e9f2;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(15,23,42,0.06);">`);
    parts.push(`<div style="background:linear-gradient(135deg,#2563eb,#4f8cff);padding:16px 20px;color:#ffffff;">`);
    parts.push(`<div style="font-size:17px;font-weight:700;line-height:1.4;">${esc(icon)} ${esc(title)}</div>`);
    parts.push(`<div style="margin-top:4px;font-size:12px;opacity:0.85;">QQ农场智能助手 · ${esc(nowText())}</div>`);
    parts.push(`</div>`);
    parts.push(`<div style="padding:16px 20px;color:#1f2937;font-size:14px;line-height:1.7;">`);
    // 把开头的键值对合成一张信息表，其余小节单独渲染
    const flatRows: Array<{ label: string; value: string }> = [];
    const restSections: ParsedSection[] = [];
    for (const sec of parsed.sections) {
        if (!sec.heading && !sec.bullets.length && !sec.paragraphs.length && sec.rows.length) flatRows.push(...sec.rows);
        else restSections.push(sec);
    }
    for (const p of parsed.intro) parts.push(`<p style="margin:0 0 10px;">${esc(p)}</p>`);
    if (flatRows.length) {
        parts.push(`<table style="width:100%;border-collapse:collapse;margin:4px 0 12px;">`);
        for (const row of flatRows) {
            parts.push(`<tr>`);
            parts.push(`<td style="padding:6px 10px 6px 0;color:#64748b;white-space:nowrap;vertical-align:top;width:1%;">${esc(row.label)}</td>`);
            parts.push(`<td style="padding:6px 0;color:#0f172a;font-weight:600;word-break:break-word;">${esc(row.value)}</td>`);
            parts.push(`</tr>`);
        }
        parts.push(`</table>`);
    }
    for (const sec of restSections) {
        if (sec.heading) {
            parts.push(`<div style="margin:14px 0 6px;padding-left:8px;border-left:3px solid #2563eb;font-weight:700;color:#0f172a;">${esc(sec.heading)}</div>`);
        }
        if (sec.rows.length) {
            parts.push(`<table style="width:100%;border-collapse:collapse;margin:2px 0 8px;">`);
            for (const row of sec.rows) {
                parts.push(`<tr><td style="padding:4px 10px 4px 0;color:#64748b;white-space:nowrap;vertical-align:top;width:1%;">${esc(row.label)}</td><td style="padding:4px 0;color:#0f172a;font-weight:600;word-break:break-word;">${esc(row.value)}</td></tr>`);
            }
            parts.push(`</table>`);
        }
        for (const b of sec.bullets) parts.push(`<div style="margin:3px 0;padding-left:14px;position:relative;"><span style="position:absolute;left:2px;color:#2563eb;">•</span>${esc(b)}</div>`);
        for (const p of sec.paragraphs) parts.push(`<p style="margin:4px 0;">${esc(p)}</p>`);
    }
    parts.push(`</div>`);
    parts.push(`<div style="padding:10px 20px;background:#f8fafc;border-top:1px solid #eef2f7;color:#94a3b8;font-size:12px;">🕒 ${esc(nowText())} · ${esc(footer)}</div>`);
    parts.push(`</div>`);
    parts.push(`</div>`);
    return parts.join('');
}

/**
 * 生成推送的三种格式。
 * @param title   消息标题
 * @param content 消息正文（支持 【小节】 / 键：值 / - 列表 写法）
 * @param opts.footer 页脚文案，默认「QQ农场智能助手」
 */
function buildCard(titleInput: string, contentInput: string, opts: { footer?: string } = {}): { text: string; markdown: string; html: string } {
    const title = String(titleInput || '').trim() || '通知';
    const content = String(contentInput || '').trim();
    const footer = String(opts.footer || 'QQ农场智能助手 · 自动通知');
    const parsed = parseContent(content);
    return {
        text: `${title}\n${content}`.trim().slice(0, 1800),
        markdown: buildMarkdown(title, parsed, footer),
        html: buildHtml(title, parsed, footer),
    };
}

module.exports = { buildCard, parseContent, escapeHtml, pickIcon };
