'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');

function riceOrder(overrides = {}) {
  return {
    id: 1,
    date: '01/01/2026',
    customer: 'In-memory test customer',
    paymentMode: 'cash',
    status: 'completed',
    coupon: '',
    items: [{
      id: 1,
      sku: 'RICE-001',
      name: 'Test rice',
      hsn: '1006',
      price: 100,
      qty: 1
    }],
    ...overrides
  };
}

test('invoice GST and totals match the values charged by order pricing', () => {
  const order = riceOrder({
    coupon: 'SAVE10',
    items: [{
      id: 1,
      sku: 'RICE-001',
      name: 'Test rice',
      hsn: '1006',
      price: 2000,
      qty: 1
    }]
  });
  const billed = pricing.computeTotals(order.items, order.coupon);
  order.subtotal = billed.subtotal;
  order.discount = billed.discount;
  order.tax = billed.tax;
  order.total = billed.total;

  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.subtotal, billed.subtotal);
  assert.equal(figures.discount, billed.discount);
  assert.equal(figures.tax, billed.tax);
  assert.equal(figures.cgst, billed.cgst);
  assert.equal(figures.sgst, billed.sgst);
  assert.equal(figures.total, billed.total);
  assert.equal(figures.rows[0].gstPercent, billed.lines[0].gstPercent);
  assert.equal(figures.rows[0].lineTax, billed.lines[0].tax);
});

test('order pricing uses the HSN rate and splits GST in half', () => {
  const totals = pricing.computeTotals(riceOrder().items, '');

  assert.equal(totals.subtotal, 100);
  assert.equal(totals.discount, 0);
  assert.equal(totals.tax, 5);
  assert.equal(totals.cgst, 2.5);
  assert.equal(totals.sgst, 2.5);
  assert.equal(totals.total, 105);
  assert.equal(totals.lines[0].gstPercent, 5);
});

test('invoice uses the order pricing HSN rate when gstRate is absent', () => {
  const figures = invoice.computeInvoiceFigures(riceOrder());

  assert.equal(figures.subtotal, 100);
  assert.equal(figures.tax, 5);
  assert.equal(figures.cgst, 2.5);
  assert.equal(figures.sgst, 2.5);
  assert.equal(figures.total, 105);
  assert.equal(figures.rows[0].gstPercent, 5);
});

test('invoice applies the capped coupon to subtotal before calculating HSN GST', () => {
  const order = riceOrder({
    coupon: 'SAVE10',
    items: [{
      id: 1,
      sku: 'RICE-001',
      name: 'Test rice',
      hsn: '1006',
      price: 2000,
      qty: 1
    }]
  });

  const orderTotals = pricing.computeTotals(order.items, order.coupon);
  const invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.equal(orderTotals.discount, 150);
  assert.equal(orderTotals.tax, 92.5);
  assert.equal(orderTotals.total, 1942.5);

  assert.equal(invoiceFigures.tax, 92.5);
  assert.equal(invoiceFigures.discount, 150);
  assert.equal(invoiceFigures.total, 1942.5);
  assert.equal(invoiceFigures.cgst, 46.25);
  assert.equal(invoiceFigures.sgst, 46.25);
  assert.equal(invoiceFigures.rows[0].lineTax, 92.5);
});

test('rendered invoice has no reconciliation warning when order pricing totals are billed', () => {
  const order = riceOrder({
    total: 105,
    coupon: '',
    tax: 5,
    discount: 0
  });

  const html = invoice.render(order);

  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
  assert.match(html, /Invoice Total<\/td><td class="r">[^<]*105\.00/);
});
