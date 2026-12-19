import http from '@/axios/index.js';

export function loginUserInfo(options) {
    return http.get('/my/loginUserInfo', options)
}

export function resetPassword(password) {
    return http.put('/my/resetPassword', {password})
}

export function userDelete() {
    return http.delete('/my/delete')
}

