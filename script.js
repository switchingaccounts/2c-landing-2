(() => {
  const EMAIL = 'info@2c.net.ua';
  const PHONE = '(048) 752-97-00';
  const MAP_URL = 'https://www.openstreetmap.org/export/embed.html?bbox=30.7054%2C46.3941%2C30.7158%2C46.3999&layer=mapnik&marker=46.39700%2C30.71063';

  document.querySelector('[data-year]').textContent = new Date().getFullYear();

  // opening hours by day of the week, 0 is Sunday
  const hours = [null, [10, 19], [10, 19], [10, 19], [10, 19], [10, 19], [10, 16]];
  const dayNames = ['неділю', 'понеділок', 'вівторок', 'середу', 'четвер', 'п’ятницю', 'суботу'];

  // day and time in Odesa, so the status is right for visitors in other timezones too
  function kyivTime() {
    const parts = {};
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Kyiv', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).forEach(p => { parts[p.type] = p.value; });
    return {
      day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday),
      minutes: parts.hour * 60 + Number(parts.minute),
    };
  }

  function showHours() {
    const { day, minutes } = kyivTime();
    const today = hours[day];
    let status, rest;

    if (today && minutes < today[0] * 60) {
      status = `Сьогодні відчиняємося о&nbsp;${today[0]}:00`;
      rest = `працюємо до&nbsp;${today[1]}:00`;
    } else if (today && minutes < today[1] * 60) {
      status = 'Зараз відчинено';
      rest = `сьогодні до&nbsp;${today[1]}:00`;
    } else {
      let next = (day + 1) % 7;
      while (!hours[next]) next = (next + 1) % 7;
      const when = next === (day + 1) % 7 ? 'завтра' : 'у&nbsp;' + dayNames[next];
      status = today ? 'Сьогодні вже зачинено' : 'Сьогодні вихідний';
      rest = `відчинимо ${when} з&nbsp;${hours[next][0]}:00 до&nbsp;${hours[next][1]}:00`;
    }
    document.querySelector('[data-today]').innerHTML = `<span class="today__status">${status}</span>, ${rest}`;

    document.querySelectorAll('.hours tr').forEach(row => {
      if (row.dataset.days.split(',').includes(String(day))) {
        row.classList.add('is-today');
        row.lastElementChild.insertAdjacentHTML('beforeend', '<span class="today-mark">сьогодні</span>');
      }
    });
  }

  showHours();

  // Mobile menu

  const menu = document.querySelector('.menu');
  const menuButton = menu.querySelector('summary');

  menu.addEventListener('toggle', () => {
    menuButton.setAttribute('aria-label', menu.open ? 'Закрити меню' : 'Меню');
    document.documentElement.style.overflow = menu.open ? 'hidden' : '';
    document.documentElement.classList.toggle('menu-open', menu.open);
  });
  menu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => { menu.open = false; });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false;
      menuButton.focus();
    }
  });
  // the menu is only for narrow screens, close it if the window gets wider
  matchMedia('(min-width: 760px)').addEventListener('change', e => {
    if (e.matches) menu.open = false;
  });

  // Map: a picture first, the real OpenStreetMap loads only after a click

  const map = document.getElementById('map');
  const mapButton = map.querySelector('.map__load');

  mapButton.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // let it open as a link in a new tab
    e.preventDefault();
    if (map.querySelector('iframe')) return;
    const frame = document.createElement('iframe');
    frame.src = MAP_URL;
    frame.title = 'Карта OpenStreetMap';
    frame.addEventListener('load', () => {
      map.classList.add('is-live');
      frame.focus();
    }, { once: true });
    map.append(frame);
    mapButton.textContent = 'Завантажуємо карту...';
  });

  // Request form

  const form = document.getElementById('request-form');
  const status = document.getElementById('form-status');
  const fields = {
    problem: document.getElementById('f-problem'),
    name: document.getElementById('f-name'),
    phone: document.getElementById('f-phone'),
    email: document.getElementById('f-email'),
    consent: document.getElementById('f-consent'),
  };

  // own messages instead of the browser ones
  form.noValidate = true;

  // a click on a device in the list selects it in the form
  document.querySelectorAll('.index .it').forEach(link => {
    link.addEventListener('click', () => {
      document.getElementById('f-device').value = link.dataset.device;
      // with a mouse put the cursor into the description, on phones don't open the keyboard
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
        requestAnimationFrame(() => fields.problem.focus({ preventScroll: true }));
      }
    });
  });

  function errorFor(key) {
    const value = fields[key].value.trim();

    if (key === 'problem' && !value) return 'Опишіть несправність, хоча б кількома словами.';
    if (key === 'name' && !value) return 'Вкажіть, як до вас звертатися.';
    if (key === 'phone') {
      if (!value && !fields.email.value.trim()) return 'Вкажіть телефон або ел. пошту, щоб менеджер міг відповісти.';
      // 0671234567 or +380671234567
      const digits = value.replace(/\D/g, '');
      if (value && digits.length !== 10 && !(digits.length === 12 && digits.startsWith('380'))) {
        return 'Перевірте номер: потрібно 10 цифр разом із кодом, наприклад 048 або 067.';
      }
    }
    if (key === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'Перевірте адресу ел. пошти.';
    if (key === 'consent' && !fields.consent.checked) return 'Без згоди на обробку даних ми не можемо прийняти заявку.';
    return '';
  }

  function check(key) {
    const input = fields[key];
    const error = document.getElementById(`f-${key}-err`);
    const message = errorFor(key);
    input.closest('.field').classList.toggle('is-invalid', Boolean(message));
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
    error.textContent = message;
    error.hidden = !message;
    return !message;
  }

  const isInvalid = input => input.closest('.field').classList.contains('is-invalid');

  for (const key in fields) {
    const input = fields[key];
    // check a filled field when the user leaves it, empty ones only on submit
    input.addEventListener(key === 'consent' ? 'change' : 'blur', () => {
      if (input.value || key === 'consent') check(key);
    });
    // after an error, check again while typing so it goes away as soon as it's fixed
    input.addEventListener('input', () => {
      if (isInvalid(input)) check(key);
      // "phone or email" error is shown under the phone field
      if (key === 'email' && isInvalid(fields.phone)) check('phone');
    });
  }

  // Ctrl+Enter in the description sends the form
  fields.problem.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  // no backend yet, so the form just opens an email with the request
  function openDraft(data) {
    const device = [data['Тип техніки'], data['Бренд і модель']].filter(Boolean).join(', ');
    const subject = device ? 'Заявка на ремонт: ' + device : 'Заявка на ремонт';
    const lines = Object.entries(data)
      .filter(([key]) => key !== 'Згода на обробку даних')
      .map(([key, value]) => `${key}: ${value}`);
    const body = lines.join('\n') + '\n\nЗгоден(на) на обробку даних для відповіді на заявку.';
    location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    status.textContent = '';

    const invalid = Object.keys(fields).filter(key => !check(key));
    if (invalid.length) {
      fields[invalid[0]].focus();
      return;
    }

    const data = {};
    for (const [key, value] of new FormData(form)) {
      if (value.trim()) data[key] = value.trim();
    }

    openDraft(data);
    status.innerHTML = `Ми відкрили лист із заявкою у вашій поштовій програмі. <strong>Щоб заявка дійшла, надішліть цей лист.</strong> Якщо програма не відкрилася, напишіть на <a href="mailto:${EMAIL}">${EMAIL}</a> або зателефонуйте <a href="tel:+380487529700">${PHONE}</a>.`;
  });
})();
