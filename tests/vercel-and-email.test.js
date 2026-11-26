import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.BREVO_API_KEY = 'test-brevo-api-key';
process.env.MAIL_FROM = '"Tahoun Store" <sender@example.com>';
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;

const { default: handler } = await import('../api/index.js');

test('Vercel API entry point exports an async request handler', () => {
  assert.equal(typeof handler, 'function');
});

test('emailService sends through the Brevo HTTP API when configured', async () => {
  const { deliverEmail } = await import('../src/services/emailService.js');
  let requestUrl;
  let requestOptions;
  mock.method(globalThis, 'fetch', async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return { ok: true, status: 201 };
  });

  try {
    const result = await deliverEmail({
      to: 'recipient@example.net',
      subject: 'Test OTP',
      html: '<p>123456</p>',
    });
    const body = JSON.parse(requestOptions.body);

    assert.equal(result.mode, 'brevo');
    assert.equal(requestUrl, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(requestOptions.method, 'POST');
    assert.equal(requestOptions.headers['api-key'], 'test-brevo-api-key');
    assert.deepEqual(body.sender, {
      name: 'Tahoun Store',
      email: 'sender@example.com',
    });
    assert.deepEqual(body.to, [{ email: 'recipient@example.net' }]);
    assert.equal(body.subject, 'Test OTP');
    assert.equal(body.htmlContent, '<p>123456</p>');
  } finally {
    mock.restoreAll();
  }
});
