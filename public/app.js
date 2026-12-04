const search = document.querySelector('#search');
const brand = document.querySelector('#brand');
const maxPrice = document.querySelector('#max-price');
const sort = document.querySelector('#sort');
const favoritesOnly = document.querySelector('#favorites-only');
const result = document.querySelector('#result');
const catalog = document.querySelector('#catalog');
const statsStatus = document.querySelector('#stats-status');

const number = new Intl.NumberFormat('kk-KZ');
const money = new Intl.NumberFormat('kk-KZ', { maximumFractionDigits: 2 });
const favoritesKey = 'avto-salon-favorites';

const sorters = {
  'price-asc': (first, second) => Number(first.price) - Number(second.price),
  'price-desc': (first, second) => Number(second.price) - Number(first.price),
  newest: (first, second) => second.year - first.year
};

let cars = [];
const favorites = loadFavorites();

function loadFavorites() {
  try {
    const savedIds = JSON.parse(localStorage.getItem(favoritesKey) ?? '[]');
    return new Set(Array.isArray(savedIds) ? savedIds.map(String) : []);
  } catch {
    return new Set();
  }
}

async function getJson(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status}`);
  }

  return response.json();
}

function formatPrice(value) {
  return `${money.format(Number(value))} ₸`;
}

function createFavoriteButton(car) {
  const id = String(car.car_id);
  const button = document.createElement('button');

  button.type = 'button';
  button.className = 'favorite-button';
  button.setAttribute('aria-label', `${car.brand} ${car.model}: таңдаулы`);

  function updateButton() {
    const selected = favorites.has(id);

    button.setAttribute('aria-pressed', String(selected));
    button.textContent = selected ? '★ Таңдаулыда' : '☆ Таңдаулыға қосу';
  }

  button.addEventListener('click', () => {
    if (favorites.has(id)) {
      favorites.delete(id);
    } else {
      favorites.add(id);
    }

    try {
      localStorage.setItem(favoritesKey, JSON.stringify([...favorites]));
    } catch {
      result.textContent = 'Браузер таңдаулыларды сақтай алмады.';
      updateButton();
      return;
    }

    if (favoritesOnly.checked) {
      renderCatalog();
      favoritesOnly.focus();
    } else {
      updateButton();
    }
  });

  updateButton();
  return button;
}

function createCarCard(car) {
  const card = document.createElement('article');
  const title = document.createElement('h2');
  const year = document.createElement('p');
  const price = document.createElement('strong');
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const specs = document.createElement('dl');

  title.textContent = `${car.brand} ${car.model}`;
  year.textContent = `${car.year} жыл`;
  price.className = 'price';
  price.textContent = formatPrice(car.price);
  summary.textContent = 'Толығырақ';
  specs.className = 'specs';

  const mileage = car.mileage_km == null
    ? null
    : `${number.format(Number(car.mileage_km))} км`;

  const fields = [
    ['Түсі', car.color],
    ['Кузов түрі', car.body_type],
    ['Беріліс қорабы', car.transmission],
    ['Отын түрі', car.fuel_type],
    ['Жүрісі', mileage]
  ];

  for (const [label, value] of fields) {
    const term = document.createElement('dt');
    const description = document.createElement('dd');

    term.textContent = label;
    description.textContent = value ?? 'Көрсетілмеген';
    specs.append(term, description);
  }

   const testDriveLink = document.createElement('a');
  testDriveLink.className = 'test-drive-link';
  testDriveLink.textContent = 'Тест-драйвқа жазылу →';
  testDriveLink.href = `/test-drive.html?${new URLSearchParams({
    carId: String(car.car_id)
  })}`;

    const photo = document.createElement('div');
  photo.className = 'car-photo';
  photo.textContent = 'Фото қосылмаған';

  if (car.photo_url) {
    const image = document.createElement('img');
    image.src = car.photo_url;
    image.alt = `${car.brand} ${car.model}`;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => {
      photo.textContent = 'Фото жүктелмеді';
    }, { once: true });
    photo.replaceChildren(image);
  }

  const sellerLink = document.createElement('a');
  sellerLink.className = 'test-drive-link';
  sellerLink.textContent = 'Сатушыға жазу →';
  sellerLink.href = `/account.html?${new URLSearchParams({
    carId: String(car.car_id)
  })}`;

  const calculatorLink = document.createElement('a');
  calculatorLink.className = 'test-drive-link';
  calculatorLink.textContent = 'Төлемді есептеу →';
  calculatorLink.href = `/account.html?${new URLSearchParams({
    price: String(car.price)
  })}#calculator`;

  card.append(
    photo, title, year, price, createFavoriteButton(car),
    testDriveLink, sellerLink, calculatorLink, details
  );
  return card;
}

function renderCatalog() {
  if (!maxPrice.validity.valid) {
    result.textContent = 'Бағаны 0 немесе одан жоғары санмен енгіз.';
    catalog.replaceChildren();
    return;
  }

  const query = search.value.trim().toLowerCase().replace(/\s+/g, ' ');

  const visibleCars = cars.filter((car) => {
    const name = `${car.brand} ${car.model}`.toLowerCase();
    const matchesSearch = name.includes(query);
    const matchesBrand = brand.value === '' || car.brand === brand.value;
    const matchesPrice =
      maxPrice.value === '' || Number(car.price) <= maxPrice.valueAsNumber;
    const matchesFavorites = !favoritesOnly.checked || favorites.has(String(car.car_id));

    return matchesSearch && matchesBrand && matchesPrice && matchesFavorites;
  });

  const compare = sorters[sort.value];
  if (compare) {
    visibleCars.sort(compare);
  }

  result.textContent = visibleCars.length
    ? `Табылған көлік саны: ${visibleCars.length}`
    : 'Осы шарттарға сай көлік табылмады.';

  catalog.replaceChildren(...visibleCars.map(createCarCard));
}

async function loadCars() {
  try {
    cars = await getJson('/api/cars');

    const brands = [...new Set(cars.map((car) => car.brand))].sort();
    for (const name of brands) {
      brand.add(new Option(name, name));
    }

    for (const control of [search, brand, maxPrice, sort, favoritesOnly]) {
      control.disabled = false;
    }

    renderCatalog();
  } catch (error) {
    result.textContent = 'Каталог жүктелмеді. Бетті жаңартып көр.';
    console.error(error);
  }
}

async function loadStats() {
  statsStatus.textContent = 'Статистика жүктеліп жатыр…';

  try {
    const [stats] = await getJson('/api/stats');

    document.querySelector('#total-cars').textContent =
      number.format(Number(stats.total_cars));

    document.querySelector('#total-brands').textContent =
      number.format(Number(stats.total_brands));

    document.querySelector('#average-price').textContent =
      stats.average_price == null ? '—' : formatPrice(stats.average_price);

    statsStatus.textContent = '';
  } catch (error) {
    statsStatus.textContent = 'Статистика жүктелмеді.';
    console.error(error);
  }
}

search.addEventListener('input', renderCatalog);
brand.addEventListener('change', renderCatalog);
maxPrice.addEventListener('input', renderCatalog);
sort.addEventListener('change', renderCatalog);
favoritesOnly.addEventListener('change', renderCatalog);

loadCars();
loadStats();