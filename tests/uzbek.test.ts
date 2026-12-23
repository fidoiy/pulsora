import { expect, it } from 'vitest';
import { modernUzbek } from '../shared/uzbek';

const change = (full: string) => {
  const [name = '', ...rest] = full.split(' ');
  const { name: first, lastName } = modernUzbek({ name, lastName: rest.join(' ') });
  return `${first} ${lastName}`.trim();
};

it.each([
  ["Asrorbek O'ktamjonov", 'Asrorbek Öktamjonov'],
  ['Asrorbek O‘ktamjonov', 'Asrorbek Öktamjonov'],
  ['Asrorbek Oʻktamjonov', 'Asrorbek Öktamjonov'],
  ['Asrorbek O`ktamjonov', 'Asrorbek Öktamjonov'],
  ["ASRORBEK O'KTAMJONOV", 'ASRORBEK ÖKTAMJONOV'],
  ["Ulug'bek", 'Uluğbek'], ["G'ayrat", 'Ğayrat'], ["Bo'ri", 'Böri'], ["Cho'lpon", 'Çölpon'],
  ['Sherzod', 'Şerzod'], ['SHERZOD', 'ŞERZOD'], ['Shahzod Karimov', 'Şahzod Karimov'], ['Dilshod', 'Dilşod'], ['Shohruh', 'Şohruh'], ['Shoxrux', 'Şoxrux'],
  ['Jamshid', 'Jamşid'], ['Rashid', 'Raşid'], ['Xurshida', 'Xurşida'], ['Shavkat', 'Şavkat'], ['Shukur', 'Şukur'], ['Ravshan', 'Ravşan'], ['Choriyev', 'Çoriyev'],
  ['Charos', 'Çaros'], ['Toshmatov', 'Toşmatov'], ['Shahnoza', 'Şahnoza'], ['Oysha', 'Oyşa'], ['Gulshan', 'Gulşan'], ['Shodiyor Qodirov', 'Şodiyor Qodirov'], ['Oyshaxon', 'Oyşaxon'], ['Ochilov', 'Oçilov'], ['Mashhura', 'Maşhura'], ['Shuhratjon', 'Şuhratjon'], ['Shamsiddin', 'Şamsiddin'], ['Eshmatov Toshmat', 'Eşmatov Toşmat'], ['Muxlisa Eshonqulova', 'Muxlisa Eşonqulova'],
  ['Ўктам Ғайратов', 'Öktam Ğayratov'], ['Шерзод Каримов', 'Şerzod Karimov'], ['Асрорбек Юсупов', 'Asrorbek Yusupov'], ['ЮСУФЖОН ҚОДИРОВ', 'YUSUFJON QODIROV'],
  ['Жаҳонгир Раҳматуллаев', 'Jahongir Rahmatullayev'], ["Ma'mura Qodirova", "Ma'mura Qodirova"], ["Is'hoqjon", "Is'hoqjon"], ['Ishoqjon', 'Ishoqjon'],
])('%s becomes %s', (old, modern) => {
  expect(change(old)).toBe(modern);
  // Saving once more changes nothing.
  expect(change(modern)).toBe(modern);
});

it.each([
  'Charles Shaw', 'Michael', 'Christopher Marsh', 'Sharon Ashley', "Sean O'Brien", "O'CONNOR", 'Rachel', 'Joshua', 'Natasha', 'Sasha Chernov', 'Shevchenko',
  'Иван Шишкин', 'Наташа Чернова', 'Елена', 'Михаил', 'Şebnem Özçelik', "D'Angelo", 'Richard', 'Shakira', 'Sheila', 'Chen Shi', 'Misha', 'Dasha', 'Mitchell', '李雷', 'Aziza Karimova', 'Shane', 'Shirley', 'Max', 'Alexander', 'Enrique', 'Xavier Sanchez', 'Jon Shaw', 'Dixon Charles', 'Saxon Marsh', 'Qing Cheng', 'Nazar Shevchenko', 'Abdullah Sheikh', 'Tariq Chaudhry', 'Назар Шевченко',
])('%s stays', (name) => expect(change(name)).toBe(name));
