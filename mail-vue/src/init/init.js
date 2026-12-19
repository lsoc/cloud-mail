import {useUserStore} from "@/store/user.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import {accessLogin} from "@/request/login.js";
import router from "@/router";
import {websiteConfig} from "@/request/setting.js";
import i18n from "@/i18n/index.js";

export async function init() {
    document.title = '\u200B'

    const settingStore = useSettingStore();
    const userStore = useUserStore();
    const accountStore = useAccountStore();

    const token = localStorage.getItem('token');
    if (!settingStore.lang) {
        let lang = navigator.language.split('-')[0]
        lang = lang === 'zh' ? lang : 'en'
        settingStore.lang = lang
    }

    i18n.global.locale.value = settingStore.lang

    const setting = await websiteConfig()
    settingStore.settings = setting
    settingStore.domainList = setting.domainList
    document.title = setting.title

    let user
    if (setting.accessSSO) {
        user = await accessUser(token)
    } else if (token) {
        user = await loginUserInfo().catch(() => null)
    }

    if (user) {
        accountStore.currentAccountId = user.account.accountId
        accountStore.currentAccount = user.account
        userStore.user = user

        for (const route of permsToRouter(user.permKeys)) {
            router.addRoute('layout', route)
        }
    }
}

// Reuse a valid Cloud Mail session. Exchange once on first visit or expiry.
async function accessUser(token) {
    const options = {noMsg: true}
    if (token) {
        try {
            return await loginUserInfo(options)
        } catch (error) {
            if (error.code !== 401) throw error
            localStorage.removeItem('token')
        }
    }
    const session = await accessLogin()
    localStorage.setItem('token', session.token)
    return loginUserInfo(options)
}
