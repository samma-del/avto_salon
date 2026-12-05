(() => {
  const element = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const kzt = new Intl.NumberFormat('kk-KZ', {
    style: 'currency',
    currency: 'KZT',
    maximumFractionDigits: 2
  });

  const roleNames = {
    customer: 'Сатып алушы',
    seller: 'Сатушы',
    admin: 'Әкімші'
  };

  async function portalApi(url, body) {
    const options = { cache: 'no-store' };

    if (body !== undefined) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    const data = await response.json().catch(() => undefined);

    if (!response.ok || data === undefined) {
      const error = new Error(data?.error ?? `Сервер қатесі (${response.status}).`);
      error.status = response.status;
      throw error;
    }

    return data;
  }

  function addOptions(select, prompt, options) {
    select.replaceChildren(new Option(prompt, ''));

    for (const [value, label] of options) {
      select.add(new Option(label, String(value)));
    }
  }

  function addItem(list, text) {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
    return item;
  }

  function addButton(parent, label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'favorite-button';
    button.textContent = label;
    button.addEventListener('click', () => handler(button));
    parent.append(button);
  }

  function carOptions(cars) {
    return cars.map((car) => [
      car.car_id,
      `${car.brand} ${car.model} · ${car.year}`
    ]);
  }

  function initAccountPage() {
    const status = element('account-status');
    const threads = element('threads');
    const chatForm = element('start-chat');
    const messageForm = element('send-message');
    const photoForm = element('photo-form');
    const bookingPanel = element('booking-panel') ?? element('booking-title').closest('section');

    let account;
    let messageVersion = 0;
    let threadVersion = 0;

    function showError(error) {
      status.textContent = error.message;
    }

    async function action(button, work) {
      button.disabled = true;
      status.textContent = '';

      try {
        await work();
      } catch (error) {
        showError(error);
      } finally {
        button.disabled = false;
      }
    }

    function bindForm(id, work) {
      const form = element(id);

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(form));
        const button = event.submitter ?? form.querySelector('button');
        action(button, () => work(fields, form));
      });
    }

    async function loadBookings() {
      const bookings = await portalApi('/api/portal/bookings');
      const list = element('bookings');
      list.replaceChildren();

      if (bookings.length === 0) {
        addItem(list, 'Тест-драйв өтінімдері жоқ.');
      }

      for (const booking of bookings) {
        const state = booking.cancelled
          ? 'Бас тартылды'
          : booking.can_cancel ? 'Брондалған' : 'Өткен';
        const customer = account.role === 'admin' ? ` · ${booking.customer_name}` : '';

        const item = addItem(
          list,
          `№${booking.request_id} · ${booking.car} · ${booking.slot}${customer} · ${state}`
        );

if (booking.fee_amount != null) {
  const payment = document.createElement('p');
  payment.textContent =
    `Тест-драйв бағасы: ${kzt.format(Number(booking.fee_amount))}`;

  if (booking.refund_amount != null) {
    payment.textContent +=
      ` · Ұсталған сома: ${kzt.format(Number(booking.retained_amount))}` +
      ` · Есептелген қайтарым: ${kzt.format(Number(booking.refund_amount))}`;
  }

  item.append(payment);
}

        if (booking.can_cancel) {
          addButton(item, 'Өтінімнен бас тарту', (button) => {
            const warning = booking.fee_amount == null
  ? `№${booking.request_id} өтінімінен бас тартасың ба?`
  : `№${booking.request_id} өтінімінен бас тартасың ба?\n` +
    'Тест-драйв күніне дейін 7%, сол күні 80% ұсталады.';

if (!confirm(warning)) return;

            action(button, async () => {
              await portalApi(`/api/portal/bookings/${booking.request_id}/cancel`, {});
              await loadBookings();
              status.textContent = 'Өтінім тоқтатылды. Уақыт қайта бос.';
            });
          });
        }
      }
    }

    async function loadMessages() {
      const id = threads.value;
      const version = ++messageVersion;
      const list = element('messages');

      list.replaceChildren();
      messageForm.hidden = true;
      if (!id) return;

      addItem(list, 'Хабарламалар жүктеліп жатыр…');

      let messages;

      try {
        messages = await portalApi(`/api/portal/threads/${id}/messages`);
      } catch (error) {
        if (version === messageVersion) {
          list.replaceChildren();
          addItem(list, error.message);
        }
        return;
      }

      if (version !== messageVersion) return;

      list.replaceChildren();
      messageForm.hidden = false;

      if (messages.length === 0) {
        addItem(list, 'Әзірге хабарлама жоқ.');
      }

      for (const message of messages) {
        const offer = message.offer_price == null
          ? ''
          : `\nБаға ұсынысы: ${kzt.format(Number(message.offer_price))}`;

        addItem(list, `${message.display_name}: ${message.body}${offer}`);
      }

      list.scrollTop = list.scrollHeight;
    }

    async function loadThreads(selected) {
      const version = ++threadVersion;
      const rows = await portalApi('/api/portal/threads');
      if (version !== threadVersion) return;

      const previous = threads.value;
      const requested = String(selected ?? previous);

      addOptions(
        threads,
        'Әңгімені таңда',
        rows.map((row) => [row.conversation_id, `${row.car} · ${row.contact}`])
      );

      if (rows.some((row) => String(row.conversation_id) === requested)) {
        threads.value = requested;
      } else if (rows.length > 0) {
        threads.value = String(rows[0].conversation_id);
      }

      if (threads.value !== previous) messageForm.reset();

      await loadMessages();

      if (rows.length === 0 && version === threadVersion) {
        addItem(element('messages'), 'Әзірге әңгіме жоқ.');
      }
    }

    async function loadUsers() {
      const users = await portalApi('/api/portal/users');
      const list = element('users');
      list.replaceChildren();

      for (const user of users) {
        const item = addItem(
          list,
          `${user.display_name} · ${user.email} · ${roleNames[user.role]}`
        );
        if (user.role === 'admin') continue;

        const role = user.role === 'seller' ? 'customer' : 'seller';
        const label = role === 'seller' ? 'Сатушы ету' : 'Сатып алушы ету';

        addButton(item, label, (button) => action(button, async () => {
          await portalApi(`/api/portal/users/${user.account_id}/role`, { role });
          await loadUsers();
          status.textContent = 'Рөл өзгертілді.';
        }));
      }
    }

    async function loadChatOptions() {
      const button = chatForm.querySelector('button');
      button.disabled = true;

      const [cars, sellers] = await Promise.all([
        portalApi('/api/cars'),
        portalApi('/api/portal/sellers')
      ]);

      const carSelect = chatForm.elements.carId;
      const sellerSelect = chatForm.elements.sellerId;

      addOptions(carSelect, 'Көлікті таңда', carOptions(cars));
      addOptions(
        sellerSelect,
        'Сатушыны таңда',
        sellers.map((seller) => [seller.account_id, seller.display_name])
      );

      const requestedCar = params.get('carId');

      if (cars.some((car) => String(car.car_id) === requestedCar)) {
        carSelect.value = requestedCar;
      }

      if (sellers.length === 1) {
        sellerSelect.value = String(sellers[0].account_id);
      }

      button.disabled = cars.length === 0 || sellers.length === 0;

      if (sellers.length === 0) {
        status.textContent = 'Сатушы аккаунты әлі қосылмаған.';
      } else if (cars.length === 0) {
        status.textContent = 'Каталогта көлік жоқ.';
      }
    }

    async function loadAccount() {
      account = await portalApi('/api/portal/me');
      element('auth-panel').hidden = Boolean(account);
      element('dashboard').hidden = !account;

      if (!account) return;

      const isCustomer = account.role === 'customer';
      const isSeller = account.role === 'seller';
      const isAdmin = account.role === 'admin';

      element('account-title').textContent = `${roleNames[account.role]} кабинеті`;
      bookingPanel.hidden = !(isCustomer || isAdmin);
      element('booking-title').textContent = isCustomer
        ? 'Менің тест-драйвтарым'
        : 'Тест-драйв өтінімдері';

      element('chat-panel').hidden = !(isCustomer || isSeller);
      chatForm.hidden = !isCustomer;
      element('photo-panel').hidden = !isAdmin;
      element('admin-panel').hidden = !isAdmin;

      const tasks = [];

      if (isCustomer || isAdmin) tasks.push(loadBookings());
      if (isCustomer || isSeller) tasks.push(loadThreads());
      if (isCustomer) tasks.push(loadChatOptions());

      if (isAdmin) {
        tasks.push(loadUsers());
        tasks.push(portalApi('/api/cars').then((cars) => {
          addOptions(photoForm.elements.carId, 'Көлікті таңда', carOptions(cars));
        }));
      }

      await Promise.all(tasks);
    }

    for (const type of ['login', 'register']) {
      bindForm(type, async (fields) => {
        await portalApi(`/api/portal/${type}`, fields);

        if (params.get('next') === 'test-drive') {
          const query = new URLSearchParams({ carId: params.get('carId') ?? '' });
          location.assign(`/test-drive.html?${query}`);
        } else if (params.get('next') === 'compare') {
          location.assign('/compare.html');
        } else {
          location.reload();
        }
      });
    }

    element('logout').addEventListener('click', (event) => {
      action(event.currentTarget, async () => {
        await portalApi('/api/portal/logout', {});
        location.assign('/account.html');
      });
    });

    bindForm('start-chat', async ({ carId, sellerId }) => {
      if (!carId || !sellerId) {
        throw new Error('Көлік пен сатушыны таңда.');
      }

      const thread = await portalApi('/api/portal/threads', {
        carId: Number(carId),
        sellerId: Number(sellerId)
      });

      await loadThreads(thread.conversation_id);
    });

    threads.addEventListener('change', () => {
      threadVersion += 1;
      status.textContent = '';
      messageForm.reset();
      loadMessages().catch(showError);
    });

    element('refresh-chat').addEventListener('click', (event) => {
      action(event.currentTarget, () => loadThreads());
    });

    bindForm('send-message', async (fields, form) => {
      const id = threads.value;
      if (!id) return;

      await portalApi(`/api/portal/threads/${id}/messages`, fields);

      if (id === threads.value) {
        form.reset();
        await loadMessages();
      }
    });

    bindForm('photo-form', async ({ carId, url }) => {
      await portalApi(`/api/portal/cars/${carId}/photo`, { url });
      status.textContent = 'Фото сақталды. Каталогты жаңарт.';
    });

    loadAccount().catch(showError);
  }

  function initCalculator() {
    const form = element('payment-form');
    const result = element('payment-result');
    const catalogPrice = Number(params.get('price'));

    if (Number.isFinite(catalogPrice) && catalogPrice > 0) {
      form.elements.price.value = catalogPrice;
    }

    form.addEventListener('input', () => {
      result.textContent = '';
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { price, down, months, rate } = Object.fromEntries(new FormData(form));
      const loan = Number(price) - Number(down);

      if (loan < 0) {
        result.textContent = 'Алғашқы жарна көлік бағасынан аспауы керек.';
        return;
      }

      const count = Number(months);
      const monthlyRate = Number(rate) / 1200;
      const monthly = monthlyRate === 0
        ? loan / count
        : loan * monthlyRate / -Math.expm1(-count * Math.log1p(monthlyRate));
      const total = monthly * count + Number(down);

      result.textContent =
        `Ай сайын: ${kzt.format(monthly)}\n` +
        `Жалпы төлем: ${kzt.format(total)}\n` +
        `Артық төлем: ${kzt.format(Math.max(0, total - Number(price)))}`;
    });
  }

  function initAdvice() {
    const form = element('advice-form');
    const result = element('advice-result');
    const login = element('advice-login');
    const choices = ['car-1', 'car-2', 'car-3'].map(element).filter(Boolean);
    const button = form.querySelector('button');
    let version = 0;

    for (const field of [...choices, form.elements.priority]) {
      field.addEventListener('change', () => {
        version += 1;
        result.textContent = '';
        if (login) login.hidden = true;
      });
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      const ids = choices.filter((select) => select.value)
        .map((select) => Number(select.value));

      if (ids.length < 2 || new Set(ids).size !== ids.length) {
        result.textContent = 'Кемінде екі түрлі көлікті таңда.';
        return;
      }

      const request = ++version;
      button.disabled = true;
      if (login) login.hidden = true;
      result.textContent = 'Ұсыныс дайындалып жатыр…';

      try {
        const data = await portalApi('/api/portal/advice', {
          ids,
          priority: form.elements.priority.value
        });

        if (request !== version) return;

        const source = data.ai ? 'ЖИ түсіндірмесі' : 'Каталог деректері бойынша есеп';
        result.textContent = `${source}\n\n${data.text}`;
      } catch (error) {
        if (request !== version) return;

        result.textContent = error.message;
        if (login) login.hidden = error.status !== 401;
      } finally {
        button.disabled = false;
      }
    });
  }

  async function initBookingAccount() {
    const link = element('booking-account-link');
    const name = element('customer-name');

    try {
      const account = await portalApi('/api/portal/me');

      if (account?.role === 'customer') {
        if (name) {
          name.value = account.display_name;
          name.readOnly = true;
        }
        return;
      }

      if (!account) {
        const query = new URLSearchParams({
          next: 'test-drive',
          carId: params.get('carId') ?? ''
        });

        link.href = `/account.html?${query}`;
        link.textContent = 'Тест-драйвқа жазылу үшін аккаунтқа кір →';
      } else {
        link.textContent = 'Тест-драйвқа сатып алушы аккаунтымен жазыл →';
      }
    } catch {
      link.textContent = 'Аккаунтты тексеру мүмкін болмады. Жеке кабинет →';
    }
  }

  if (element('account-title')) initAccountPage();
  if (element('payment-form')) initCalculator();
  if (element('advice-form')) initAdvice();
  if (element('booking-account-link')) initBookingAccount();
})();