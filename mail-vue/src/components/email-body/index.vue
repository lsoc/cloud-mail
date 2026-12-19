<template>
  <div>
    <div v-if="message.hasRemote || trusted" class="privacy" role="status">
      <span>{{ t(allowed ? 'remoteImagesAllowed' : 'remoteImagesBlocked') }}</span>
      <button v-if="!allowed" type="button" @click="once = true">{{ t('loadImagesOnce') }}</button>
      <button v-if="trustKey" type="button" @click="toggleTrust">
        {{ t(trusted ? 'revokeImageTrust' : 'trustImageSender') }}
      </button>
    </div>
    <iframe ref="frame" :title="t('messageBody')" :srcdoc="source"
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            referrerpolicy="no-referrer" @load="observeBody" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { prepareEmail } from '@/utils/email-html.js'

const props = defineProps({
  email: { type: Object, required: true },
  user: String,
  domain: String,
})
const { t } = useI18n()
const frame = ref(null)
const once = ref(false)
const trusted = ref(false)
const allowed = computed(() => once.value || trusted.value)
const sender = computed(() => props.email.sendEmail?.trim().toLowerCase())
const trustKey = computed(() => {
  if (!props.user || !sender.value) return ''
  // Keep a change of envelope sender from inheriting the displayed From's trust.
  const envelope = props.email.senderEmail?.trim().toLowerCase() || ''
  return 'cloud-mail:images:' + JSON.stringify([props.user, sender.value, envelope])
})

watch([() => props.email.emailId, trustKey], () => {
  once.value = false
  trusted.value = false
  try {
    if (trustKey.value) trusted.value = localStorage.getItem(trustKey.value) === '1'
  } catch { /* Storage disabled: leave remote images blocked. */ }
}, { immediate: true })

function onStorage(event) {
  if (event.key === trustKey.value || event.key === null) {
    trusted.value = event.newValue === '1'
    once.value = false
  }
}
onMounted(() => window.addEventListener('storage', onStorage))
onBeforeUnmount(() => window.removeEventListener('storage', onStorage))

async function toggleTrust() {
  const key = trustKey.value
  if (!key) return
  const grant = !trusted.value
  if (grant) {
    try {
      await ElMessageBox.confirm(t('confirmImageTrust', { sender: sender.value }), t('trustImageSender'), {
        confirmButtonText: t('trustImageSender'), cancelButtonText: t('cancel'),
      })
    } catch { return }
    if (key !== trustKey.value) return
  }
  try {
    if (grant) localStorage.setItem(key, '1')
    else localStorage.removeItem(key)
    trusted.value = grant
    once.value = false
  } catch {
    ElMessage.error(t('imageTrustFailed'))
  }
}

const message = computed(() => prepareEmail(props.email.content, {
  emailId: props.email.emailId, domain: props.domain, allow: allowed.value,
}))

// Apply a separate network policy before the browser sees any email markup.
// In particular, img-src 'self' would also permit the Worker's /proxy endpoint.
const source = computed(() => {
  const { attachments, html } = message.value
  const images = ['data:', attachments]
  if (allowed.value) images.push(location.origin + '/proxy')
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src " + images.join(' ')
  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
    '<meta http-equiv="x-dns-prefetch-control" content="off"><meta name="referrer" content="no-referrer"><style>' +
    'body{display:flow-root;margin:0;color:#13181d;background:white;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}' +
    'img{max-width:100%;height:auto}table{max-width:100%}a{color:#1e5eff}pre{white-space:pre-wrap}</style><body>' + html
})

let observer
function observeBody() {
  observer?.disconnect()
  const el = frame.value
  const body = el?.contentDocument?.body
  if (!body) return
  observer = new ResizeObserver(() => {
    el.style.height = Math.ceil(body.getBoundingClientRect().height) + 'px'
  })
  observer.observe(body)
}
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
iframe { display: block; width: 100%; border: 0; }
.privacy {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
  font-size: 13px;
}
button {
  background: transparent;
  padding: 3px 0;
  border: 0;
  color: var(--el-color-primary);
  cursor: pointer;
  font: inherit;
}
button:hover { text-decoration: underline; }
</style>
