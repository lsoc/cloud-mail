import DOMPurify from 'dompurify'
import { toOssDomain } from './convert.js'

// Parse only in an inert template document. Even a detached, live-document
// <img> can start a request before a subsequent rewrite gets a chance to run.
function cleanBody(html, quote) {
    const inert = document.createElement('template').content.ownerDocument
    const body = inert.createElement('div')
    body.innerHTML = html
    const forbidden = ['base', 'link', 'meta', 'form', 'input', 'button', 'template',
        'audio', 'video', 'track', 'object', 'embed', 'iframe', 'noscript']
    if (quote) forbidden.push('style')
    DOMPurify.sanitize(body, {
        IN_PLACE: true,
        USE_PROFILES: { html: true },
        FORBID_TAGS: forbidden,
        FORBID_ATTR: ['ping', 'autofocus', 'poster', 'action', 'formaction', 'is',
            ...(quote ? ['style', 'srcset'] : [])],
        ALLOW_DATA_ATTR: false,
    })
    for (const link of body.querySelectorAll('a[href]')) {
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
    }
    return body
}

function attachmentBase(domain) {
    return new URL(toOssDomain(domain) + '/attachments/', location.origin).href
}

// Only Worker-generated attachment keys and inline images bypass consent.
// Treat previously cached /proxy links just like the original remote URLs.
export function prepareEmail(html, { emailId, domain, allow = false, quote = false } = {}) {
    const body = cleanBody(html, quote)
    const attachments = attachmentBase(domain)
    let hasRemote = false

    function imageUrl(raw) {
        let value = raw.trim()
        if (!value || /^data:image\//i.test(value)) return value
        if (/^(?:\{\{domain\}\}|\/)attachments\/[a-f0-9]{32}(?:\.[\w-]+)?$/i.test(value)) {
            return attachments + value.split('/').pop()
        }
        hasRemote = true
        if (!allow || quote || !emailId) return ''
        if (value.startsWith('/proxy?')) {
            value = new URL(value, location.origin).searchParams.get('url') || ''
        }
        if (value.startsWith('//')) value = 'https:' + value
        if (!/^https?:\/\//i.test(value)) return ''
        return '/proxy?' + new URLSearchParams({ url: value, emailId: String(emailId) })
    }

    for (const node of body.querySelectorAll('[src], [background], [srcset]')) {
        if (node.matches('img') && isTrackingPixel(node)) {
            node.remove()
            continue
        }
        for (const attr of ['src', 'background']) {
            if (!node.hasAttribute(attr)) continue
            const url = imageUrl(node.getAttribute(attr))
            if (url) node.setAttribute(attr, url)
            else node.removeAttribute(attr)
        }
        if (node.hasAttribute('srcset')) {
            // Keep the comma between a data URI's metadata and its payload.
            const candidates = node.getAttribute('srcset').split(/,(?=\s*(?:https?:|\/|data:|\{\{domain\}\}))/i).map(entry => {
                const [src, size] = entry.trim().split(/\s+/)
                if (size && !/^[\d.]+[wx]$/.test(size)) return ''
                const url = imageUrl(src)
                return url && (size ? url + ' ' + size : url)
            }).filter(Boolean)
            if (candidates.length) node.setAttribute('srcset', candidates.join(', '))
            else node.removeAttribute('srcset')
        }
    }

    // The reader's CSP also blocks imports, fonts, media and any CSS URLs
    // the best-effort rewrite does not recognize. Quotes have no CSS at all.
    function rewriteCss(css) {
        return css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_, quote, src) => {
            const url = imageUrl(src)
            return url ? 'url("' + url.replace(/["\\\r\n]/g, '') + '")' : 'none'
        })
    }
    for (const node of body.querySelectorAll('[style]')) {
        node.setAttribute('style', rewriteCss(node.getAttribute('style')))
    }
    for (const node of body.querySelectorAll('style')) node.textContent = rewriteCss(node.textContent)
    return { html: body.innerHTML, hasRemote, attachments }
}

function isTrackingPixel(node) {
    const dimension = key => (node.style[key] || node.getAttribute(key) || '').trim()
    const w = dimension('width')
    const h = dimension('height')
    const zero = /^(?:0+(?:\.0+)?|\.0+)(?:px|%)?$/i
    return zero.test(w) || zero.test(h) || (/^1(px)?$/i.test(w) && /^1(px)?$/i.test(h))
}

export function escapeText(text) {
    const span = document.createElement('span')
    span.textContent = text || ''
    return span.innerHTML
}
