import app from '../hono/hono';
import loginService from '../service/login-service';
import result from '../model/result';
import userContext from '../security/user-context';

// The Worker has verified the Access assertion before dispatching to Hono.
app.post('/login/access', async (c) => {
	if (!c.env.access_sso || c.req.header('Origin') !== new URL(c.req.url).origin) {
		return c.json(result.fail('Access denied', 403), 403);
	}
	const token = await loginService.login(c, { email: c.env.admin }, true);
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok({ token }));
});

app.post('/login', async (c) => {
	const token = await loginService.login(c, await c.req.json());
	return c.json(result.ok({ token: token }));
});

app.post('/register', async (c) => {
	const jwt = await loginService.register(c, await c.req.json());
	return c.json(result.ok(jwt));
});

app.delete('/logout', async (c) => {
	await loginService.logout(c, userContext.getUserId(c));
	return c.json(result.ok());
});

