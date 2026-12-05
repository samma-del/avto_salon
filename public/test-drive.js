const form = document.querySelector('#test-drive-form');
const car = document.querySelector('#car');
const customerName = document.querySelector('#customer-name');
const date = document.querySelector('#date');
const time = document.querySelector('#time');
const submit = document.querySelector('#submit');
const message = document.querySelector('#booking-message');

let availabilityRequest = 0;

function resetTimes(placeholder) {
  time.replaceChildren(new Option(placeholder, ''));
  time.disabled = true;
  submit.disabled = true;
}

async function loadTimes() {
  const requestId = ++availabilityRequest;
  resetTimes('Алдымен көлік пен күнді таңда');

  if (!car.value || !date.value) {
    return;
  }

  resetTimes('Бос уақыттар жүктеліп жатыр…');

  try {
    const params = new URLSearchParams({
      carId: car.value,
      date: date.value
    });

    const response = await fetch(`/api/test-drives/available?${params}`, {
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const times = await response.json();

    if (requestId !== availabilityRequest) {
      return;
    }

    if (times.length === 0) {
      resetTimes('Бұл күнге бос уақыт жоқ');
      return;
    }

    time.replaceChildren(new Option('Уақытты таңда', ''));

    for (const slot of times) {
      time.add(new Option(slot, slot));
    }

    time.disabled = false;
  } catch {
    if (requestId === availabilityRequest) {
      resetTimes('Бос уақыттар жүктелмеді');
      message.textContent = 'Күнді қайта таңда немесе бетті жаңарт.';
    }
  }
}

async function loadCars() {
  try {
    const response = await fetch('/api/cars');

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const cars = await response.json();

    if (cars.length === 0) {
      message.textContent = 'Каталогта көлік жоқ.';
      return;
    }

    for (const item of cars) {
      const label = `${item.brand} ${item.model} · ${item.year}`;
      car.add(new Option(label, String(item.car_id)));
    }

    car.disabled = false;
 const selectedCarId = new URLSearchParams(window.location.search).get('carId');

    if (selectedCarId && Array.from(car.options).some((option) => option.value === selectedCarId)) {
  car.value = selectedCarId;
  await loadTimes();
}
  } catch {
    message.textContent = 'Көліктер жүктелмеді. Бетті жаңартып көр.';
  }
}

function updateSelection() {
  message.textContent = '';
  loadTimes();
}

car.addEventListener('change', updateSelection);
date.addEventListener('change', updateSelection);

time.addEventListener('change', () => {
  submit.disabled = !time.value;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const booking = {
    carId: Number(car.value),
    customerName: customerName.value.trim(),
    date: date.value,
    time: time.value
  };

  const fields = [car, customerName, date, time];

  for (const field of fields) {
    field.disabled = true;
  }

  submit.disabled = true;
  message.textContent = 'Өтінім жіберіліп жатыр…';

  let refreshTimes = false;

  try {
    const response = await fetch('/api/test-drives', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(booking)
    });

    refreshTimes = response.status === 409;
    const data = await response.json();

    if (!response.ok) {
      message.textContent = data.error ?? 'Өтінімді сақтау мүмкін болмады.';
      return;
    }

    form.reset();
    refreshTimes = true;
    message.textContent = `Өтінім қабылданды. Нөмірі: ${data.requestId}`;
    location.assign(`/payment.html?booking=${encodeURIComponent(data.requestId)}`);
    message.textContent = `Өтінім қабылданды. Нөмірі: ${data.requestId}`;
    refreshTimes = true;
  } finally {
    for (const field of fields) {
      field.disabled = false;
    }

    if (refreshTimes) {
      await loadTimes();
    } else {
      submit.disabled = !time.value;
    }
  }
});

loadCars();