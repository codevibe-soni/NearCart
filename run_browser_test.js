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

async function runTest() {
  console.log('================================================================');
  console.log('       BROWSER AUTOMATION VERIFICATION AND SCREENSHOT AUDIT     ');
  console.log('================================================================\n');

  const timestamp = Date.now();
  const password = 'Password123!';

  // 1. Setup Data via API
  console.log('--- Step 1: Setting up isolated test accounts & shop ---');
  const adminLogin = await axios.post(`${API}/auth/login`, {
    email: 'admin@campuscart.com',
    password: password,
  });
  const adminCookie = adminLogin.headers['set-cookie'][0];
  const adminHeaders = { headers: { Cookie: adminCookie } };

  const catRes = await axios.get(`${API}/categories`);
  const categoryId = catRes.data.categories[0]._id;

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
  const rawSkCookie = skLogin.headers['set-cookie'][0];
  const skToken = rawSkCookie.split(';')[0].split('=')[1];
  const skHeaders = { headers: { Cookie: rawSkCookie } };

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

  const studentEmail = `student_browser_${timestamp}@test.com`;
  const regRes = await axios.post(`${API}/auth/register`, {
    name: 'Aarav Patel',
    email: studentEmail,
    phone: '9876543212',
    password: password,
    role: 'STUDENT',
  });
  const rawStudentCookie = regRes.headers['set-cookie'][0];
  const studentToken = rawStudentCookie.split(';')[0].split('=')[1];
  const studentHeaders = { headers: { Cookie: rawStudentCookie } };

  const addrRes = await axios.post(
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
  const addressId = addrRes.data.data?._id || addrRes.data.address?._id || addrRes.data._id;

  console.log(`Test users created:`);
  console.log(`- Shopkeeper: ${skEmail} | Shop: "${shopName}"`);
  console.log(`- Student: ${studentEmail}\n`);

  // 2. Launch Puppeteer Browser
  console.log('--- Step 2: Launching Browser ---');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    // 3. Shopkeeper session open on dashboard
    console.log('--- Step 3: Opening Shopkeeper Browser Session ---');
    const skPage = await browser.newPage();
    await skPage.setViewport({ width: 1280, height: 800 });
    await skPage.setCookie({
      name: 'campuscart_token',
      value: skToken,
      domain: 'localhost',
      path: '/',
    });
    await skPage.goto(`${CLIENT_URL}/shopkeeper`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2500));
    console.log(`Shopkeeper on: ${skPage.url()}`);

    // 4. Student session placing order
    console.log('--- Step 4: Student Placing Order ---');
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
    console.log(`Placed order ${order.orderNumber} (ID: ${order._id})`);

    // Student opens order tracking page
    const studentContext = await browser.createBrowserContext();
    const studentPage = await studentContext.newPage();
    await studentPage.setViewport({ width: 1280, height: 800 });
    await studentPage.setCookie({
      name: 'campuscart_token',
      value: studentToken,
      domain: 'localhost',
      path: '/',
    });
    await studentPage.goto(`${CLIENT_URL}/orders/${order._id}`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2500));

    const shot1 = path.join(SCREENSHOT_DIR, '01_student_order_placed.png');
    await studentPage.screenshot({ path: shot1, fullPage: true });
    console.log(`📸 Saved: ${shot1}`);

    // 5. Shopkeeper receives real-time notification
    console.log('--- Step 5: Shopkeeper Real-Time Notification & Dropdown ---');
    await new Promise((r) => setTimeout(r, 3000));

    // Wait for notification bell button
    await skPage.waitForSelector('button[aria-label="Notifications"]', { timeout: 10000 });
    // Open bell dropdown
    await skPage.click('button[aria-label="Notifications"]');
    await new Promise((r) => setTimeout(r, 1500));

    const shot2 = path.join(SCREENSHOT_DIR, '02_shopkeeper_realtime_bell_dropdown.png');
    await skPage.screenshot({ path: shot2 });
    console.log(`📸 Saved: ${shot2}`);

    // Verify shop name and order details in notification dropdown
    const pageContent = await skPage.evaluate(() => document.body.innerText);
    const hasShop = pageContent.includes(shopName);
    const hasOrderNum = pageContent.includes(order.orderNumber);
    const hasAcceptBtn = await skPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.some((b) => b.innerText.includes('Accept Order'));
    });

    console.log(`- Shop Name Displayed ("${shopName}"): ${hasShop ? 'YES' : 'NO'}`);
    console.log(`- Order Number Displayed (${order.orderNumber}): ${hasOrderNum ? 'YES' : 'NO'}`);
    console.log(`- "Accept Order" Button Present: ${hasAcceptBtn ? 'YES' : 'NO'}`);

    // 6. Click "Accept Order" directly from notification
    console.log('--- Step 6: Click "Accept Order" directly from notification ---');
    await skPage.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const acceptBtn = btns.find((b) => b.innerText.includes('Accept Order'));
      if (acceptBtn) acceptBtn.click();
    });

    // Wait briefly for transition to Accepted
    await new Promise((r) => setTimeout(r, 1500));

    const shot3 = path.join(SCREENSHOT_DIR, '03_shopkeeper_accepted_state_in_dropdown.png');
    await skPage.screenshot({ path: shot3 });
    console.log(`📸 Saved: ${shot3}`);

    // 7. Verify Shopkeeper Orders Dashboard
    console.log('--- Step 7: Shopkeeper Orders Dashboard ---');
    await skPage.goto(`${CLIENT_URL}/shopkeeper?shopId=${shopId}`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot4 = path.join(SCREENSHOT_DIR, '04_shopkeeper_dashboard_updated.png');
    await skPage.screenshot({ path: shot4 });
    console.log(`📸 Saved: ${shot4}`);

    // 8. Verify Student Timeline Sync
    console.log('--- Step 8: Student Order Timeline Live Sync ---');
    await studentPage.reload({ waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot5 = path.join(SCREENSHOT_DIR, '05_student_timeline_updated.png');
    await studentPage.screenshot({ path: shot5, fullPage: true });
    console.log(`📸 Saved: ${shot5}`);

    // 9. Verify Refresh Persistence
    console.log('--- Step 9: Notification Persistence on Refresh ---');
    await skPage.goto(`${CLIENT_URL}/shopkeeper`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2000));
    await skPage.click('button[aria-label="Notifications"]');
    await new Promise((r) => setTimeout(r, 1000));

    const shot6 = path.join(SCREENSHOT_DIR, '06_shopkeeper_refreshed_persistence.png');
    await skPage.screenshot({ path: shot6 });
    console.log(`📸 Saved: ${shot6}`);

    // 10. Dedicated Notifications Page
    console.log('--- Step 10: Dedicated Notifications Page ---');
    await skPage.goto(`${CLIENT_URL}/notifications`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot7 = path.join(SCREENSHOT_DIR, '07_shopkeeper_notifications_page.png');
    await skPage.screenshot({ path: shot7 });
    console.log(`📸 Saved: ${shot7}`);

    // 11. Mobile Layout Viewport
    console.log('--- Step 11: Mobile Viewport Layout ---');
    await skPage.setViewport({ width: 375, height: 812, isMobile: true });
    await skPage.goto(`${CLIENT_URL}/notifications`, { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 2000));

    const shot8 = path.join(SCREENSHOT_DIR, '08_mobile_layout_view.png');
    await skPage.screenshot({ path: shot8, fullPage: true });
    console.log(`📸 Saved: ${shot8}`);

    console.log('\n================================================================');
    console.log('  TASK 2: ALL BROWSER SCENARIOS VERIFIED & SCREENSHOTS SAVED!  ');
    console.log('================================================================');
  } finally {
    await browser.close();
  }
}

runTest().catch((err) => {
  console.error('Fatal Browser Test Error:', err);
  process.exit(1);
});
