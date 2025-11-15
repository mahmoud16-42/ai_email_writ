import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Order from '@/lib/models/Order';
import Product from '@/lib/models/Product';
import { getTokenFromRequest, verifyToken } from '@/lib/auth';

function checkAdmin(request: NextRequest) {
  const token = getTokenFromRequest(request);
  if (!token) {
    return { authorized: false, error: 'Unauthorized' };
  }

  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    return { authorized: false, error: 'Admin access required' };
  }

  return { authorized: true, payload };
}

export async function GET(request: NextRequest) {
  try {
    await connectDB();

    const authCheck = checkAdmin(request);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: 403 }
      );
    }

    const orders = await Order.find({});
    const products = await Product.find({});

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, order) => sum + order.totalAmount, 0);
    
    const ordersByStatus = {
      pending: orders.filter(o => o.status === 'pending').length,
      processing: orders.filter(o => o.status === 'processing').length,
      shipped: orders.filter(o => o.status === 'shipped').length,
      delivered: orders.filter(o => o.status === 'delivered').length,
      cancelled: orders.filter(o => o.status === 'cancelled').length,
    };

    const productSales: { [key: string]: { name: string; quantity: number; revenue: number } } = {};
    
    orders.forEach(order => {
      order.items.forEach(item => {
        if (!productSales[item.productId]) {
          productSales[item.productId] = {
            name: item.name,
            quantity: 0,
            revenue: 0,
          };
        }
        productSales[item.productId].quantity += item.quantity;
        productSales[item.productId].revenue += item.price * item.quantity;
      });
    });

    const bestSellers = Object.entries(productSales)
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    const revenueByMonth: { [key: string]: number } = {};
    orders.forEach(order => {
      const month = new Date(order.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      revenueByMonth[month] = (revenueByMonth[month] || 0) + order.totalAmount;
    });

    const monthlyRevenue = Object.entries(revenueByMonth).map(([month, revenue]) => ({
      month,
      revenue,
    }));

    return NextResponse.json({
      totalOrders,
      totalRevenue,
      totalProducts: products.length,
      activeProducts: products.filter(p => p.active).length,
      ordersByStatus,
      bestSellers,
      monthlyRevenue,
    });
  } catch (error: any) {
    console.error('Get analytics error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
