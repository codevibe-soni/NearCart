import axios from 'axios';
import mongoose from './server/node_modules/mongoose/index.js';
import Order from './server/models/Order.js';
import Product from './server/models/Product.js';
import Notification from './server/models/Notification.js';

const API = 'http://localhost:5000/api';

async function testConcurrency() {
  console.log('====================================================');
  console.log('  TASK 4: CONCURRENT ACCEPTANCE TESTING');
  console.log('====================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/campuscart');
  console.log('Connected to DB');

  const timestamp = Date.now();
  const adminEmail = 'admin@campuscart.com';
  const adminPassword = 'Password123!';

  // 1. Admin login to get category & manage
  const adminLogin = await axios.post(`${API}/auth/login`, {
    email: adminEmail,
    password: adminPassword,
  });
  const adminCookie = adminLogin.headers['set-cookie'][0];
  const adminHeaders = { headers: { Cookie: adminCookie } };

  const catRes = await axios.get(`${API}/categories`);
  const categoryId = catRes.data.categories[0]._id;

  // 2. Create Shopkeeper & Shop
  const skEmail = `sk_concurrent_${timestamp}@test.com`;
  const skPassword = 'Password123!';
  await axios.post(
    `${API}/auth/admin/create-staff`,
    {
      name: 'Concurrent Shopkeeper',
      email: skEmail,
      phone: `98765${Math.floor(10000 + Math.random() * 90000)}`,
      password: skPassword,
      role: 'SHOPKEEPER',
    },
    adminHeaders
  );

  const skLogin = await axios.post(`${API}/auth/login`, {
    email: skEmail,
    password: skPassword,
  });
  const skCookie = skLogin.headers['set-cookie'][0];
  const skHeaders = { headers: { Cookie: skCookie } };

  const shopRes = await axios.post(
    `${API}/shopkeeper/shop`,
    {
      name: `Concurrency Shop ${timestamp}`,
      description: 'Testing concurrency safety',
      category: categoryId,
      address: 'Campus Main Gate',
    },
    skHeaders
  );
  const shopId = shopRes.data.shop._id;
  await axios.put(`${API}/shopkeeper/shop?shopId=${shopId}`, { latitude: 28.6139, longitude: 77.2090 }, skHeaders);

  // 3. Create Product with initial stock = 50
  const initialStock = 50;
  const prodRes = await axios.post(
    `${API}/shopkeeper/products?shopId=${shopId}`,
    {
      name: `Concurrent Product ${timestamp}`,
      description: 'Stock concurrency test',
      price: 100,
      category: categoryId,
      stock: initialStock,
      unit: 'item',
    },
    skHeaders
  );
  const productId = prodRes.data.product._id;

  // 4. Create Student
  const studentEmail = `student_concurrent_${timestamp}@test.com`;
  const studentReg = await axios.post(`${API}/auth/register`, {
    name: 'Concurrent Student',
    email: studentEmail,
    password: 'Password@123',
    role: 'STUDENT',
    phone: '9876543212',
  });
  const studentCookie = studentReg.headers['set-cookie'][0];
  const studentHeaders = { headers: { Cookie: studentCookie } };

  // 5. Add Address & Place Order (order quantity = 2)
  const orderQuantity = 2;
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

  // Add to cart
  await axios.post(`${API}/cart/add`, { productId: productId, quantity: orderQuantity }, studentHeaders);

  const orderRes = await axios.post(
    `${API}/orders`,
    {
      addressId,
      paymentMethod: 'COD',
      customerPhone: '9876543212',
      idempotencyKey: `idemp_concurrent_${timestamp}`,
    },
    studentHeaders
  );
  const order = orderRes.data.data || orderRes.data.order;
  const orderId = order._id;
  console.log(`Created test order ${orderId} in status: ${order.orderStatus}`);

  // Check product stock after order placement (should be 50 - 2 = 48)
  const productAfterOrder = await Product.findById(productId);
  console.log(`Product stock after order placement: ${productAfterOrder.stock} (expected 48)`);

  // Count student notifications before acceptance
  const notifsBefore = await Notification.countDocuments({
    relatedOrder: orderId,
    title: 'Order Accepted',
  });
  console.log(`"Order Accepted" notifications before acceptance: ${notifsBefore}`);

  // 6. SIMULTANEOUS CONCURRENT ACCEPTANCE REQUESTS
  console.log('\n--- Sending 2 SIMULTANEOUS PATCH acceptance requests ---');
  const req1 = axios.patch(
    `${API}/shopkeeper/orders/${orderId}/status?shopId=${shopId}`,
    { orderStatus: 'SHOP_ACCEPTED' },
    skHeaders
  );
  const req2 = axios.patch(
    `${API}/shopkeeper/orders/${orderId}/status?shopId=${shopId}`,
    { orderStatus: 'SHOP_ACCEPTED' },
    skHeaders
  );

  const [res1, res2] = await Promise.allSettled([req1, req2]);

  const status1 = res1.status === 'fulfilled' ? res1.value.status : res1.reason.response?.status;
  const data1 = res1.status === 'fulfilled' ? res1.value.data : res1.reason.response?.data;
  const status2 = res2.status === 'fulfilled' ? res2.value.status : res2.reason.response?.status;
  const data2 = res2.status === 'fulfilled' ? res2.value.data : res2.reason.response?.data;

  console.log(`Request 1 Result: HTTP ${status1} - ${data1?.message || JSON.stringify(data1)}`);
  console.log(`Request 2 Result: HTTP ${status2} - ${data2?.message || JSON.stringify(data2)}`);

  // 7. Verify Database State
  const finalOrder = await Order.findById(orderId);
  const finalProduct = await Product.findById(productId);
  const notifsAfter = await Notification.countDocuments({
    relatedOrder: orderId,
    title: 'Order Accepted',
  });

  console.log('\n--- Final Verification ---');
  console.log(`Final Order Status: ${finalOrder.orderStatus}`);
  console.log(`Final Product Stock: ${finalProduct.stock} (expected ${initialStock - orderQuantity})`);
  console.log(`Total "Order Accepted" notifications created: ${notifsAfter}`);

  const exactlyOne200 = (status1 === 200 && status2 === 400) || (status1 === 400 && status2 === 200);
  const onlyOneSucceeded = (status1 === 200 ? 1 : 0) + (status2 === 200 ? 1 : 0) === 1;
  const stockUnchangedByAccept = finalProduct.stock === initialStock - orderQuantity;
  const exactlyOneAcceptedNotif = notifsAfter === 1;

  console.log('\n--- Concurrency Test Assertions ---');
  console.log(`Assertion 1 (Exactly one operation succeeded): ${onlyOneSucceeded ? 'PASS' : 'FAIL'}`);
  console.log(`Assertion 2 (Rejected request received 400 invalid transition): ${exactlyOne200 ? 'PASS' : 'FAIL'}`);
  console.log(`Assertion 3 (Inventory not updated twice): ${stockUnchangedByAccept ? 'PASS' : 'FAIL'}`);
  console.log(`Assertion 4 (No duplicate acceptance notifications): ${exactlyOneAcceptedNotif ? 'PASS' : 'FAIL'}`);
  console.log(`Assertion 5 (Final DB state consistent: SHOP_ACCEPTED): ${finalOrder.orderStatus === 'SHOP_ACCEPTED' ? 'PASS' : 'FAIL'}`);

  await mongoose.disconnect();

  if (onlyOneSucceeded && stockUnchangedByAccept && exactlyOneAcceptedNotif && finalOrder.orderStatus === 'SHOP_ACCEPTED') {
    console.log('\n CONCURRENT ACCEPTANCE TEST: PASSED ALL ASSERTIONS');
    process.exit(0);
  } else {
    console.log('\n CONCURRENT ACCEPTANCE TEST: FAILED ASSERTIONS');
    process.exit(1);
  }
}

testConcurrency().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
