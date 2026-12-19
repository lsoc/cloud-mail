import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair, exportJWK } from 'jose';
import { accessEnabled, verifyAccess } from '../src/security/access.js';
import jwtUtils from '../src/utils/jwt-utils.js';

const env = {
	admin: 'admin@example.org',
	access_sso: { team: 'example', aud: 'mail-app', email: 'owner@example.org' }
};

test('Access requires a signed application token for one configured owner', async t => {
	const { publicKey, privateKey } = await generateKeyPair('RS256');
	const key = { ...await exportJWK(publicKey), kid: 'one' };
	const issuer = 'https://example.cloudflareaccess.com';
	const fetch = t.mock.method(globalThis, 'fetch', async url => {
		assert.equal(String(url), issuer + '/cdn-cgi/access/certs');
		return Response.json({ keys: [key] });
	});
	const claims = {
		iss: issuer, aud: ['mail-app'], sub: 'owner-id', type: 'app',
		exp: Math.floor(Date.now() / 1000) + 300, email: 'Owner@example.org'
	};
	const request = async (overrides, signer = privateKey) => {
		const jwt = await new SignJWT({ ...claims, ...overrides })
			.setProtectedHeader({ alg: 'RS256', kid: key.kid }).sign(signer);
		return new Request('https://mail.example.org', { headers: { 'Cf-Access-Jwt-Assertion': jwt } });
	};
	assert.equal(accessEnabled({}), false);
	assert.equal(accessEnabled({access_sso: false}), false);
	assert.equal(accessEnabled({access_sso: ''}), true);
	assert.equal(await verifyAccess(new Request('https://mail.example.org', {
		headers: { 'Cf-Access-Authenticated-User-Email': env.access_sso.email }
	}), env), false);
	assert.equal(await verifyAccess(await request({}), { ...env, access_sso: {} }), false);
	assert.equal(await verifyAccess(await request({}), env), true);
	for (const invalid of [
		{ iss: 'https://other.cloudflareaccess.com' }, { aud: 'wrong' }, { type: 'org' },
		{ email: 'another@example.org' }, { exp: 1 }, { exp: undefined }, { sub: '' },
		{ nbf: claims.exp + 1 }
	]) {
		assert.equal(await verifyAccess(await request(invalid), env), false);
	}
	const other = await generateKeyPair('RS256');
	assert.equal(await verifyAccess(await request({}, other.privateKey), env), false);
	assert.equal(fetch.mock.callCount(), 1);
});

test('Access and password sessions are isolated across config changes', async () => {
	const password = { env: { jwt_secret: 'test-only' } };
	const access = { env: { ...password.env, ...env } };
	const old = await jwtUtils.generateToken(password, { userId: 1 });
	const sso = await jwtUtils.generateToken(access, { userId: 1, access: env.admin });
	assert.equal(await jwtUtils.verifyToken(access, old), null);
	assert.equal(await jwtUtils.verifyToken(password, sso), null);
	assert.equal((await jwtUtils.verifyToken(access, sso)).userId, 1);
	assert.equal((await jwtUtils.verifyToken(password, old)).userId, 1);
});
