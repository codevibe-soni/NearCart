import axios from 'axios';
import { io } from 'socket.io-client';

const API = 'http://localhost:5000/api';
const SOCKET_URL = 'http://localhost:5000';

async function runTest() {
  console.log('================================================================');
  console.log('  NEARCART: SHOPKEEPER ORDER NOTIFICATION ENHANCEMENT TEST SUITE');
  console.log('================================================================\n');

  const testResults = [];
  const recordResult = (name, passed, details = '') => {
    testResults.push({ name, passed, details });
    const mark = passed ? '✅ PASS' : '❌ FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  };

  let socketSK1 = null;
  let socketSK2 = null;
  let socketStudent = null;

  try {
    const timestamp = Date.now();
    const adminEmail = 'admin@campuscart.com';
    const adminPassword = 'Password123!';

    // 1. Admin Login
    console.log('--- SETUP 1: Authenticating Admin ---');
    const adminLogin = await axios.post(`${API}/auth/login`, {
      email: adminEmail,
      password: adminPassword,
    });
    const adminCookie = adminLogin.headers['set-cookie'] ? adminLogin.headers['set-cookie'][0] : '';
    const adminHeaders = { headers: { Cookie: adminCookie } };
    console.log('Admin login successful.\n');

    // 2. Setup Category
    const catRes = await axios.get(`${API}/categories`);
    const categoryId = catRes.data.categories[0]._id;

    // 3. Setup Primary Shopkeeper (owns Gupta General Store & Sharma Sweets)
    console.log('--- SETUP 2: Creating Primary Shopkeeper & 2 Shops ---');
    const sk1Email = `sk_primary_${timestamp}@example.com`;
    const password = 'Password123!';
    await axios.post(
      `${API}/auth/admin/create-staff`,
      { name: 'Gupta Owner', email: sk1Email, phone: '9876543210', password, role: 'SHOPKEEPER' },
      adminHeaders
    );

    const sk1Login = await axios.post(`${API}/auth/login`, { email: sk1Email, password });
    const sk1Cookie = sk1Login.headers['set-cookie'][0];
    const sk1Headers = { headers: { Cookie: sk1Cookie } };
    const sk1User = sk1Login.data.user;

    const shop1Res = await axios.post(
      `${API}/shopkeeper/shop`,
      { name: `Gupta General Store ${timestamp}`, description: 'Daily Essentials', category: categoryId, address: 'Campus Main Gate' },
      sk1Headers
    );
    const shop2Res = await axios.post(
      `${API}/shopkeeper/shop`,
      { name: `Sharma Sweets & Snacks ${timestamp}`, description: 'Fresh Sweets', category: categoryId, address: 'Campus Food Court' },
      sk1Headers
    );
    const shop1 = shop1Res.data.shop;
    const shop2 = shop2Res.data.shop;

    // Configure coordinates for shops
    await axios.put(`${API}/shopkeeper/shop?shopId=${shop1._id}`, { latitude: 28.6139, longitude: 77.2090 }, sk1Headers);
    await axios.put(`${API}/shopkeeper/shop?shopId=${shop2._id}`, { latitude: 28.6140, longitude: 77.2091 }, sk1Headers);

    // Add product to Shop 1 and Shop 2
    const prod1Res = await axios.post(
      `${API}/shopkeeper/products?shopId=${shop1._id}`,
      { name: 'Biscuits Pack', category: categoryId, price: 50, stock: 100, unit: 'packet' },
      sk1Headers
    );
    const prod1 = prod1Res.data.product;

    const prod2Res = await axios.post(
      `${API}/shopkeeper/products?shopId=${shop2._id}`,
      { name: 'Gulab Jamun Plate', category: categoryId, price: 80, stock: 100, unit: 'plate' },
      sk1Headers
    );
    const prod2 = prod2Res.data.product;

    // 4. Setup Secondary Shopkeeper (owns Verma Electronics) for unauthorized tests
    console.log('--- SETUP 3: Creating Secondary Shopkeeper & Shop ---');
    const sk2Email = `sk_secondary_${timestamp}@example.com`;
    await axios.post(
      `${API}/auth/admin/create-staff`,
      { name: 'Verma Owner', email: sk2Email, phone: '9876543211', password, role: 'SHOPKEEPER' },
      adminHeaders
    );
    const sk2Login = await axios.post(`${API}/auth/login`, { email: sk2Email, password });
    const sk2Cookie = sk2Login.headers['set-cookie'][0];
    const sk2Headers = { headers: { Cookie: sk2Cookie } };
    const sk2User = sk2Login.data.user;

    const shop3Res = await axios.post(
      `${API}/shopkeeper/shop`,
      { name: `Verma Electronics ${timestamp}`, description: 'Gadgets', category: categoryId, address: 'Campus Tech Hub' },
      sk2Headers
    );
    const shop3 = shop3Res.data.shop;
    await axios.put(`${API}/shopkeeper/shop?shopId=${shop3._id}`, { latitude: 28.6141, longitude: 77.2092 }, sk2Headers);

    // 5. Setup Student User
    console.log('--- SETUP 4: Creating Student User & Address ---');
    const studentEmail = `student_${timestamp}@example.com`;
    const regRes = await axios.post(`${API}/auth/register`, {
      name: 'Rohan Sharma',
      email: studentEmail,
      phone: '9876543212',
      password,
      role: 'STUDENT',
    });
    const studentCookie = regRes.headers['set-cookie'][0];
    const studentHeaders = { headers: { Cookie: studentCookie } };
    const studentUser = regRes.data.user;

    // Add address for student
    const addrRes = await axios.post(
      `${API}/addresses`,
      {
        label: 'HOSTEL',
        hostelName: 'Ganga Hostel',
        roomNumber: '304',
        fullAddress: 'Room 304, Ganga Hostel, Campus Block A',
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

    // 6. Connect Socket.IO clients
    console.log('--- SETUP 5: Establishing Real-Time Socket.IO Connections ---');
    const sk1TokenRes = await axios.get(`${API}/auth/socket-token`, sk1Headers);
    const sk1SocketToken = sk1TokenRes.data.socketToken || sk1TokenRes.data.data?.socketToken;

    const sk2TokenRes = await axios.get(`${API}/auth/socket-token`, sk2Headers);
    const sk2SocketToken = sk2TokenRes.data.socketToken || sk2TokenRes.data.data?.socketToken;

    const studentTokenRes = await axios.get(`${API}/auth/socket-token`, studentHeaders);
    const studentSocketToken = studentTokenRes.data.socketToken || studentTokenRes.data.data?.socketToken;

    socketSK1 = io(SOCKET_URL, { auth: { token: sk1SocketToken }, transports: ['websocket'] });
    socketSK2 = io(SOCKET_URL, { auth: { token: sk2SocketToken }, transports: ['websocket'] });
    socketStudent = io(SOCKET_URL, { auth: { token: studentSocketToken }, transports: ['websocket'] });

    await new Promise((resolve) => setTimeout(resolve, 1500));
    console.log('Sockets connected.\n');

    // Prepare real-time event listeners
    const sk1Notifications = [];
    const sk1OrderUpdated = [];
    const sk2Notifications = [];
    const studentOrderUpdated = [];

    socketSK1.on('notification:new', (notif) => sk1Notifications.push(notif));
    socketSK1.on('order:updated', (data) => sk1OrderUpdated.push(data));
    socketSK2.on('notification:new', (notif) => sk2Notifications.push(notif));
    socketStudent.on('order:updated', (data) => studentOrderUpdated.push(data));

    // =========================================================================
    // TEST 1: Student places order for Shop 1 ("Gupta General Store")
    // =========================================================================
    console.log('>>> TEST SCENARIO 1, 2, 3: Order Placement, Shopkeeper Notification & Shop Name <<<');
    // Add prod1 to cart
    await axios.post(`${API}/cart/add`, { productId: prod1._id, quantity: 2 }, studentHeaders);

    const order1Res = await axios.post(
      `${API}/orders`,
      {
        addressId,
        paymentMethod: 'COD',
        idempotencyKey: `idemp_order1_${timestamp}`,
      },
      studentHeaders
    );
    const order1 = order1Res.data.data;
    recordResult('1. Student successfully places an order', order1Res.data.success, `Order ID: ${order1.orderNumber}`);

    // Wait for Socket.IO event propagation
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Check Socket.IO delivery to SK1
    const sk1Notif = sk1Notifications.find((n) => n.relatedOrder?._id === order1._id || n.relatedOrder === order1._id);
    recordResult(
      '2. Correct shopkeeper receives real-time notification',
      Boolean(sk1Notif),
      `Notification ID: ${sk1Notif?._id}`
    );

    // Verify SK2 did NOT receive SK1's notification
    const sk2ReceivedWrong = sk2Notifications.some((n) => n.relatedOrder?._id === order1._id || n.relatedOrder === order1._id);
    recordResult(
      'Security: Unauthorized shopkeeper does not receive notification',
      !sk2ReceivedWrong,
      'SK2 notifications clean'
    );

    // Verify Shop Name in real-time notification payload
    const realTimeShopName = sk1Notif?.relatedOrder?.shop?.name;
    const expectedShopName1 = shop1.name;
    const shopNameMatchesRealTime = realTimeShopName === expectedShopName1;
    recordResult(
      '3. Correct shop name appears in real-time notification payload',
      shopNameMatchesRealTime,
      `Expected: "${expectedShopName1}", Got: "${realTimeShopName}"`
    );

    // Verify message text also includes the shop name
    const msgHasShopName = sk1Notif?.message?.includes(expectedShopName1);
    recordResult(
      '3b. Shop name appears in notification message text',
      msgHasShopName,
      `Message: "${sk1Notif?.message}"`
    );

    // Verify Shop Name persistence after page refresh (GET /api/notifications)
    const sk1FetchNotif = await axios.get(`${API}/notifications`, sk1Headers);
    const persistedNotif = sk1FetchNotif.data.data.find((n) => n._id === sk1Notif?._id);
    const persistedShopName = persistedNotif?.relatedOrder?.shop?.name;
    recordResult(
      '3c. Shop name available after page refresh / persistence',
      persistedShopName === expectedShopName1,
      `Persisted shop name: "${persistedShopName}"`
    );

    // =========================================================================
    // TEST 2: Accept Order Button Eligibility & Direct Acceptance
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 4, 5, 6: Accept Order from Notification & Status Transitions <<<');
    const isPendingOrder = persistedNotif?.relatedOrder?.orderStatus === 'PLACED';
    recordResult('4. Order is in pending status (eligible for acceptance)', isPendingOrder, `Status: ${persistedNotif?.relatedOrder?.orderStatus}`);

    // Shopkeeper accepts order directly using the acceptance API
    const acceptRes = await axios.patch(
      `${API}/shopkeeper/orders/${order1._id}/status?shopId=${shop1._id}`,
      { orderStatus: 'SHOP_ACCEPTED' },
      sk1Headers
    );
    recordResult(
      '5. Shopkeeper successfully accepts the order directly from notification',
      acceptRes.data.success && acceptRes.data.order?.orderStatus === 'SHOP_ACCEPTED',
      `New status: ${acceptRes.data.order?.orderStatus}`
    );

    // Wait for Socket.IO event propagation
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Verify Socket.IO order:updated emitted to Shopkeeper
    const sk1UpdatedEvent = sk1OrderUpdated.find((e) => e.orderId === order1._id);
    recordResult(
      '6. Notification & Shopkeeper state receives order:updated socket event',
      sk1UpdatedEvent?.orderStatus === 'SHOP_ACCEPTED',
      `Shopkeeper received order:updated status: ${sk1UpdatedEvent?.orderStatus}`
    );

    // Verify Socket.IO order:updated emitted to Student
    const studentUpdatedEvent = studentOrderUpdated.find((e) => e.orderId === order1._id);
    recordResult(
      '8. Student order timeline reflects updated status via real-time sync',
      studentUpdatedEvent?.orderStatus === 'SHOP_ACCEPTED',
      `Student received order:updated status: ${studentUpdatedEvent?.orderStatus}`
    );

    // Verify Shopkeeper order dashboard API reflects updated status
    const sk1OrdersListRes = await axios.get(`${API}/shopkeeper/orders?shopId=${shop1._id}`, sk1Headers);
    const dashboardOrder = sk1OrdersListRes.data.orders.find((o) => o._id === order1._id);
    recordResult(
      '7. Shopkeeper order dashboard reflects the updated accepted status',
      dashboardOrder?.orderStatus === 'SHOP_ACCEPTED',
      `Dashboard orderStatus: ${dashboardOrder?.orderStatus}`
    );

    // Verify Student order tracking endpoint reflects updated status
    const studentOrderCheck = await axios.get(`${API}/orders/${order1._id}`, studentHeaders);
    recordResult(
      '8b. Student order details API reflects the updated accepted status',
      studentOrderCheck.data.data?.orderStatus === 'SHOP_ACCEPTED',
      `Student orderStatus: ${studentOrderCheck.data.data?.orderStatus}`
    );

    // =========================================================================
    // TEST 3: Duplicate Clicks and Idempotency Protection
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 9, 12: Duplicate Acceptance Prevention <<<');
    try {
      await axios.patch(
        `${API}/shopkeeper/orders/${order1._id}/status?shopId=${shop1._id}`,
        { orderStatus: 'SHOP_ACCEPTED' },
        sk1Headers
      );
      recordResult('9 & 12. Multiple / duplicate acceptance calls rejected', false, 'Expected rejection but call succeeded');
    } catch (err) {
      const isExpected400 = err.response?.status === 400;
      recordResult(
        '9 & 12. Multiple / duplicate acceptance calls rejected by backend',
        isExpected400,
        `HTTP ${err.response?.status}: "${err.response?.data?.message}"`
      );
    }

    // =========================================================================
    // TEST 4: Unauthorized Shopkeeper Cannot Accept Another Shopkeeper's Order
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 10: Security & Authorization Verification <<<');
    // Place a 2nd order for Shop 1
    await axios.post(`${API}/cart/add`, { productId: prod1._id, quantity: 1 }, studentHeaders);
    const order2Res = await axios.post(
      `${API}/orders`,
      {
        addressId,
        paymentMethod: 'COD',
        idempotencyKey: `idemp_order2_${timestamp}`,
      },
      studentHeaders
    );
    const order2 = order2Res.data.data;

    // SK2 (Verma Electronics) tries to accept Order 2 (Gupta General Store)
    try {
      await axios.patch(
        `${API}/shopkeeper/orders/${order2._id}/status?shopId=${shop3._id}`,
        { orderStatus: 'SHOP_ACCEPTED' },
        sk2Headers
      );
      recordResult('10. Unauthorized shopkeeper cannot accept another shopkeeper order', false, 'Allowed unauthorized acceptance!');
    } catch (err) {
      const status = err.response?.status;
      const isRejected = status === 404 || status === 403;
      recordResult(
        '10. Unauthorized shopkeeper cannot accept another shopkeeper order',
        isRejected,
        `HTTP ${status}: "${err.response?.data?.message}"`
      );
    }

    // =========================================================================
    // TEST 5: Cancelled Order Cannot Be Accepted
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 11: Cancelled Order Handling <<<');
    // Student cancels Order 2
    await axios.patch(`${API}/orders/${order2._id}/cancel`, { cancellationReason: 'Ordered by mistake' }, studentHeaders);
    const cancelledCheck = await axios.get(`${API}/orders/${order2._id}`, studentHeaders);
    const isCancelled = cancelledCheck.data.data?.orderStatus === 'CANCELLED';

    try {
      await axios.patch(
        `${API}/shopkeeper/orders/${order2._id}/status?shopId=${shop1._id}`,
        { orderStatus: 'SHOP_ACCEPTED' },
        sk1Headers
      );
      recordResult('11. Cancelled orders cannot be accepted', false, 'Allowed acceptance of cancelled order!');
    } catch (err) {
      const isRejected = err.response?.status === 400;
      recordResult(
        '11. Cancelled orders cannot be accepted',
        isCancelled && isRejected,
        `HTTP ${err.response?.status}: "${err.response?.data?.message}"`
      );
    }

    // =========================================================================
    // TEST 6: Multi-Shop Discrimination (Shop 1 vs Shop 2 under same owner)
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 14: Multi-Shop Correct Shop Name Discrimination <<<');
    // Clear cart and add prod2 from Shop 2 ("Sharma Sweets & Snacks")
    await axios.delete(`${API}/cart/clear`, studentHeaders);
    await axios.post(`${API}/cart/add`, { productId: prod2._id, quantity: 1 }, studentHeaders);
    const order3Res = await axios.post(
      `${API}/orders`,
      {
        addressId,
        paymentMethod: 'COD',
        idempotencyKey: `idemp_order3_${timestamp}`,
      },
      studentHeaders
    );
    const order3 = order3Res.data.data;

    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Fetch notifications for SK1
    const sk1NotifsAll = await axios.get(`${API}/notifications`, sk1Headers);
    const notifOrder3 = sk1NotifsAll.data.data.find(
      (n) => n.relatedOrder?._id === order3._id || n.relatedOrder === order3._id
    );

    const shop3NameFromNotif = notifOrder3?.relatedOrder?.shop?.name;
    const expectedShopName2 = shop2.name;

    recordResult(
      '14. Multiple shops display their distinct correct shop names',
      shop3NameFromNotif === expectedShopName2 && persistedShopName === expectedShopName1,
      `Shop 1 Order shows: "${persistedShopName}", Shop 2 Order shows: "${shop3NameFromNotif}"`
    );

    // =========================================================================
    // TEST 7: Standard Notification Operations (Read/Unread)
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 15: Existing Notification Features (Read / Unread / Read-All) <<<');
    const initialUnreadRes = await axios.get(`${API}/notifications/unread-count`, sk1Headers);
    const initialUnread = initialUnreadRes.data.count;

    // Mark single notification as read
    if (notifOrder3?._id) {
      const readRes = await axios.patch(`${API}/notifications/${notifOrder3._id}/read`, {}, sk1Headers);
      recordResult('15a. Mark notification as read preserves populated shop details', readRes.data.success && readRes.data.data?.relatedOrder?.shop?.name === expectedShopName2);
    }

    // Mark all read
    const markAllRes = await axios.patch(`${API}/notifications/read-all`, {}, sk1Headers);
    const finalUnreadRes = await axios.get(`${API}/notifications/unread-count`, sk1Headers);
    recordResult('15b. Mark all as read succeeds', markAllRes.data.success && finalUnreadRes.data.count === 0, `Unread count: ${finalUnreadRes.data.count}`);

    // =========================================================================
    // TEST 8: Existing Order Acceptance from Order Management Page
    // =========================================================================
    console.log('\n>>> TEST SCENARIO 16: Existing Order Acceptance from Order Management Page <<<');
    const standardAcceptRes = await axios.patch(
      `${API}/shopkeeper/orders/${order3._id}/status?shopId=${shop2._id}`,
      { orderStatus: 'SHOP_ACCEPTED' },
      sk1Headers
    );
    recordResult(
      '16. Existing order acceptance from order management page continues to work',
      standardAcceptRes.data.success && standardAcceptRes.data.order?.orderStatus === 'SHOP_ACCEPTED'
    );

    // =========================================================================
    // SUMMARY
    // =========================================================================
    console.log('\n================================================================');
    console.log('                   VERIFICATION TEST SUMMARY                     ');
    console.log('================================================================');
    const passedCount = testResults.filter((r) => r.passed).length;
    const totalCount = testResults.length;
    console.log(`Total Scenarios Tested: ${totalCount}`);
    console.log(`Passed: ${passedCount}`);
    console.log(`Failed: ${totalCount - passedCount}`);

    if (passedCount === totalCount) {
      console.log('\n🎉 ALL 18 SCENARIOS & CRITERIA PASSED SUCCESSFULLY!\n');
    } else {
      console.error('\n⚠️ SOME TESTS FAILED!\n');
      process.exit(1);
    }
  } catch (err) {
    console.error('\n💥 Test execution error:', err.message || err);
    if (err.response) {
      console.error('Response status:', err.response.status);
      console.error('Response data:', err.response.data);
    }
    process.exit(1);
  } finally {
    if (socketSK1) socketSK1.disconnect();
    if (socketSK2) socketSK2.disconnect();
    if (socketStudent) socketStudent.disconnect();
  }
}

runTest();
