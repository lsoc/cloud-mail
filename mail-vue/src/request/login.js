import http from '@/axios/index.js';

export function login(email, password, token) {
    return http.post('/login', {email, password, token})
}

export function accessLogin() {
    return http.post('/login/access', {}, {noMsg: true})
}

export function logout(options) {
    return http.delete('/logout', options)
}

export function register(form) {
    return http.post('/register', form)
}
