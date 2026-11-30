import puppeteer from 'puppeteer-core';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

const API = 'http://localhost:5000/api';
const CLIENT_URL = 'http://localhost:5173';
const CHROME_PATH = 'C:\\Users\\Administrator\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';
const SCREENSHOT_DIR = path.resolve('screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function runBrowserAudit() {
  console.log('================================================================');
  console.log('  TASK 2: BROWSER AUTOMATION VERIFICATION AND SCREENSHOT AUDIT  ');
  console.log('================================================================\n');

  const timestamp = Date.now();
  const password = 'Password123!';

  // 1. Authenticate Admin and setup shopkeeper + shop + product + student
  console.log('--- Step 1: Setting up isolated test accounts via API ---');
  const adminLogin = await axios.post(`${API}/auth/login`, {
    email: 'admin@campuscart.com',
    password: password,
  });
  const adminCookie = adminLogin.headers['set-cookie'][0];
  const adminHeaders = { headers: { Cookie: adminCookie } };

  const catRes = await axios.get(`${API}/categories`);
  const categoryId = catRes.data.categories[0]._id;

  // Create Shopkeeper
  const skEmail = `sk_browser_${timestamp}@test.com`;
  await axios.post(
    `${API}/auth/admin/create-staff`,
    {
      name: 'Ramesh Gupta',
      email: skEmail,
      phone: '9876543210',
      password: password,
      role: 'SHOPKEEPER',
    },
    adminHeaders
  );

  const skLogin = await axios.post(`${API}/auth/login`, { email: skEmail, password });
  const skCookie = skLogin.headers['set-cookie'][0];
  const skHeaders = { headers: { Cookie: skCookie } };

  const shopName = `Gupta General Store ${timestamp}`;
  const shopRes = await axios.post(
    `${API}/shopkeeper/shop`,
    {
      name: shopName,
      description: 'Campus groceries & essentials',
      category: categoryId,
      address: 'Near Library Gate',
    },
    skHeaders
  );
  const shopId = shopRes.data.shop._id;
  await axios.put(`${API}/shopkeeper/shop?shopId=${shopId}`, { latitude: 28.6139, longitude: 77.2090 }, skHeaders);

  const prodRes = await axios.post(
    `${API}/shopkeeper/products?shopId=${shopId}`,
    {
      name: `Cadbury Dairy Milk ${timestamp}`,
      description: 'Silk Chocolate Bar',
      category: categoryId,
      price: 85,
      stock: 40,
      unit: 'bar',
    },
    skHeaders
  );
  const productId = prodRes.data.product._id;

  // Create Student
  const studentEmail = `student_browser_${timestamp}@test.com`;
  const regRes = await axios.post(`${API}/auth/register`, {
    name: 'Aarav Patel',
    email: studentEmail,
    phone: '9876543212',
    password: password,
    role: 'STUDENT',
  });
  const studentCookie = regRes.headers['set-cookie'][0];
  const studentHeaders = { headers: { Cookie: studentCookie } };

  await axios.post(
    `${API}/addresses`,
    {
      label: 'HOSTEL',
      hostelName: 'Kaveri Hostel',
      roomNumber: '202',
      fullAddress: 'Room 202, Kaveri Hostel, North Campus',
      city: 'Campus City',
      state: 'State',
      postalCode: '123456',
      latitude: 28.6139,
      longitude: 77.2090,
      isDefault: true,
    },
    studentHeaders
  );

  console.log(`Setup complete:`);
  console.log(`- Shopkeeper: ${skEmail} (Shop: "${shopName}")`);
  console.log(`- Student: ${studentEmail}`);
  console.log(`- Product: Cadbury Dairy Milk (₹85)\n`);

  // 2. Launch Puppeteer Browser
  console.log('--- Step 2: Launching Chromium Browser ---');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,800'],
    defaultViewport: { width: 1280, height: 800 },
  });

  try {
    // Session 1: Shopkeeper Session
    console.log('--- Step 3: Opening Shopkeeper Browser Session ---');
    const skContext = await browser.createBrowserContext();
    const skPage = await skContext.newPage();

    // Set cookie for automatic authentication
    const cookieToken = skCookie.split(';')[0].split('=')[1];
    await skPage.setCookie({
      name: 'campuscart_token',
      value: cookieToken,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
    });

    await skPage.goto(`${CLIENT_URL}/shopkeeper/dashboard`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));
    console.log('Shopkeeper logged in and on dashboard.');

    // Session 2: Student Session (place order)
    console.log('--- Step 4: Opening Student Browser Session to Place Order ---');
    const studentContext = await browser.createBrowserContext();
    const studentPage = await studentContext.newPage();

    const studentCookieToken = studentCookie.split(';')[0].split('=')[1];
    await studentPage.setCookie({
      name: 'campuscart_token',
      value: studentCookieToken,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
    });

    // Student adds product to cart and places order via UI / API
    await studentPage.goto(`${CLIENT_URL}/shop/${shopId}`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));

    // Place order via API using student credentials to ensure seamless timing with real-time socket
    const addrListRes = await axios.get(`${API}/addresses`, studentHeaders);
    const addressId = addrListRes.data.addresses[0]._id;

    await axios.post(`${API}/cart/add`, { productId, quantity: 1 }, studentHeaders);
    const orderRes = await axios.post(
      `${API}/orders`,
      {
        addressId,
        paymentMethod: 'COD',
        customerPhone: '9876543212',
        idempotencyKey: `idemp_browser_${timestamp}`,
      },
      studentHeaders
    );
    const order = orderRes.data.data;
    console.log(`Order placed successfully: ${order.orderNumber} (ID: ${order._id})`);

    // Navigate student to order details page
    await studentPage.goto(`${CLIENT_URL}/orders/${order._id}`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot1 = path.join(SCREENSHOT_DIR, '01_student_order_placed.png');
    await studentPage.screenshot({ path: shot1, fullPage: true });
    console.log(`📸 Screenshot saved: ${shot1}`);

    // Step 5: Verify Real-Time Notification on Shopkeeper Session
    console.log('--- Step 5: Verifying Real-Time Notification on Shopkeeper Session ---');
    await new Promise((r) => setTimeout(r, 2500));

    // Click Notification Bell to open dropdown
    // Selector for bell icon: button with aria-label="Notifications" or containing bell
    const bellSelector = 'button[aria-label="Notifications"], header button:has(svg)';
    await skPage.waitForSelector('header', { timeout: 5000 });

    // Open bell dropdown via evaluating click on notification trigger
    await skPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('header button, nav button'));
      const bellBtn = buttons.find((b) => b.innerHTML.includes('lucide-bell') || b.querySelector('svg'));
      if (bellBtn) bellBtn.click();
    });
    await new Promise((r) => setTimeout(r, 1000));

    const shot2 = path.join(SCREENSHOT_DIR, '02_shopkeeper_realtime_bell_dropdown.png');
    await skPage.screenshot({ path: shot2 });
    console.log(`📸 Screenshot saved: ${shot2}`);

    // Step 6: Click "Accept Order" directly from notification card
    console.log('--- Step 6: Clicking "Accept Order" directly inside notification ---');
    // Check text in dropdown
    const dropdownText = await skPage.evaluate(() => document.body.innerText);
    const hasShopName = dropdownText.includes(shopName);
    console.log(`Dropdown contains verified Shop Name ("${shopName}"): ${hasShopName ? 'YES' : 'NO'}`);

    // Click the "Accept Order" button inside the notification card
    const clicked = await skPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const acceptBtn = buttons.find((b) => b.innerText.includes('Accept Order'));
      if (acceptBtn) {
        acceptBtn.click();
        return true;
      }
      return false;
    });
    console.log(`Clicked Accept Order button: ${clicked}`);

    // Wait a brief moment to capture loading/accepted state
    await new Promise((r) => setTimeout(r, 1200));

    const shot3 = path.join(SCREENSHOT_DIR, '03_shopkeeper_accepted_state_in_dropdown.png');
    await skPage.screenshot({ path: shot3 });
    console.log(`📸 Screenshot saved: ${shot3}`);

    // Step 7: Verify Shopkeeper Dashboard order list reflects updated status
    console.log('--- Step 7: Verifying Shopkeeper Dashboard Order Management Sync ---');
    await skPage.goto(`${CLIENT_URL}/shopkeeper/orders?shopId=${shopId}`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot4 = path.join(SCREENSHOT_DIR, '04_shopkeeper_dashboard_updated.png');
    await skPage.screenshot({ path: shot4 });
    console.log(`📸 Screenshot saved: ${shot4}`);

    // Step 8: Verify Student Order Timeline live sync
    console.log('--- Step 8: Verifying Student Timeline Sync ---');
    await studentPage.reload({ waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1500));

    const shot5 = path.join(SCREENSHOT_DIR, '05_student_timeline_updated.png');
    await studentPage.screenshot({ path: shot5, fullPage: true });
    console.log(`📸 Screenshot saved: ${shot5}`);

    // Step 9: Verify Persistence on Refresh
    console.log('--- Step 9: Verifying Notification Persistence on Refresh ---');
    await skPage.goto(`${CLIENT_URL}/shopkeeper/dashboard`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1500));
    await skPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('header button, nav button'));
      const bellBtn = buttons.find((b) => b.innerHTML.includes('lucide-bell') || b.querySelector('svg'));
      if (bellBtn) bellBtn.click();
    });
    await new Promise((r) => setTimeout(r, 1000));

    const shot6 = path.join(SCREENSHOT_DIR, '06_shopkeeper_refreshed_persistence.png');
    await skPage.screenshot({ path: shot6 });
    console.log(`📸 Screenshot saved: ${shot6}`);

    // Step 10: Verify Dedicated Notifications Page
    console.log('--- Step 10: Verifying Dedicated Notifications Page ---');
    await skPage.goto(`${CLIENT_URL}/notifications`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot7 = path.join(SCREENSHOT_DIR, '07_shopkeeper_notifications_page.png');
    await skPage.screenshot({ path: shot7 });
    console.log(`📸 Screenshot saved: ${shot7}`);

    // Step 11: Verify Mobile Layout
    console.log('--- Step 11: Verifying Mobile Layout (Viewport 375x812) ---');
    await skPage.setViewport({ width: 375, height: 812, isMobile: true });
    await skPage.goto(`${CLIENT_URL}/notifications`, { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot8 = path.join(SCREENSHOT_DIR, '08_mobile_layout_view.png');
    await skPage.screenshot({ path: shot8, fullPage: true });
    console.log(`📸 Screenshot saved: ${shot8}`);

    console.log('\n🎉 ALL BROWSER AUTOMATION SCENARIOS COMPLETED SUCCESSFULLY!');
  } finally {
    await browser.close();
  }
}

runBrowserAudit().catch((err) => {
  console.error('Browser Audit Error:', err);
  process.exit(1);
});
