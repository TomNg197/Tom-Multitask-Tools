const T = require('../lib/translate.js');
const a = require('assert');
(async () => {
  const sorry = async () => ({ status: 200, body: '<html>... /sorry/index ... captcha</html>', location: '' });
  const ok = async () => ({ status: 200, body: JSON.stringify([[['xin chào', 'hello']], null, 'en']), location: '' });
  const r302 = async () => ({ status: 302, body: '', location: 'https://consent.google.com/ml?x' });
  await a.rejects(T.translate('hi', 'vi', [sorry]), /captcha/);
  await a.rejects(T.translate('hi', 'vi', [r302]), /đồng ý cookie/);
  a.equal((await T.translate('hello', 'vi', [sorry, ok])).text, 'xin chào'); // session bị chặn → Node https cứu
  a.equal((await T.translate('hello', 'vi', [r302, ok])).text, 'xin chào');
  a.ok(T.webUrl('a b', 'vi').includes('tl=vi') && T.webUrl('a b').includes('text=a%20b'));
  console.log('translate tests 5/5 ok');
})().catch((e) => { console.error(e); process.exit(1); });
