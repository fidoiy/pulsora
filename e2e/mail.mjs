// Stands in for the mail service in the tests: keeps the last letter of every address. Nothing leaves this computer.
import { createServer } from 'node:http';

const letters = new Map();
createServer((request, response) => {
  if (request.method !== 'POST') {
    const letter = letters.get(new URL(request.url, 'http://localhost').searchParams.get('to'));
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(letter ?? null));
  }
  let body = '';
  request.on('data', (part) => (body += part)).on('end', () => {
    const letter = JSON.parse(body);
    // An address that starts with "bounce-" is one the service refuses.
    if (letter.to[0].startsWith('bounce-')) return response.writeHead(422).end('{}');
    letters.set(letter.to[0], letter);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"id":"1"}');
  });
}).listen(8798);
