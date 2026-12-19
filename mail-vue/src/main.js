import {createApp} from 'vue';
import App from './App.vue';
import router from './router';
import './style.css';
import { init } from '@/init/init.js';
import { createPinia } from 'pinia';
import piniaPersistedState from 'pinia-plugin-persistedstate';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'nprogress/nprogress.css';
import perm from "@/perm/perm.js";
const pinia = createPinia().use(piniaPersistedState)
import i18n from "@/i18n/index.js";
const app = createApp(App).use(pinia)
try {
    await init()
    app.use(router).use(i18n).directive('perm',perm)
    app.config.devtools = true
    app.mount('#app')
} catch {
    // Do not redirect a failed Access exchange to the password form or a reload loop.
    const retry = document.createElement('button')
    retry.textContent = i18n.global.t('initRetry')
    retry.onclick = () => location.reload()
    document.getElementById('loading-first').replaceChildren(retry)
}
