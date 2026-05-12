import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pkg from '@prisma/client';
const { PrismaClient } = pkg;

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Database connection with connection pool configuration for Neon
const prisma = new PrismaClient({
  log: ['error', 'warn'],
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Initialize database on startup
const initializeDatabase = async () => {
  let retries = 5;
  let connected = false;

  while (retries > 0 && !connected) {
    try {
      await prisma.$connect();
      connected = true;
      console.log('Connected to database');
    } catch (error) {
      retries--;
      if (retries === 0) throw error;
      console.warn(`Database connection failed. Retrying in 2s... (${5 - retries}/5)`);
      await sleep(2000);
    }
  }

  try {
    // Ensure only one exchange rate exists - delete all if multiple exist, create if none exists
    const existingRates = await prisma.exchangeRate.findMany();
    if (existingRates.length === 0) {
      await prisma.exchangeRate.create({
        data: {
          rate: 120.50
        }
      });
      console.log('Default exchange rate created');
    } else if (existingRates.length > 1) {
      const latestRate = existingRates.sort((a, b) =>
        new Date(b.updatedAt) - new Date(a.updatedAt)
      )[0];

      await prisma.exchangeRate.deleteMany({});

      await prisma.exchangeRate.create({
        data: {
          rate: latestRate.rate
        }
      });
      console.log(`Cleaned up ${existingRates.length - 1} duplicate rate(s), kept most recent rate`);
    } else {
      console.log('Exchange rate verified (single rate exists)');
    }

    console.log('Database initialized successfully');
  } catch (error) {
    console.error('Database initialization error:', error);
  }
};

// Exchange Rate API Routes
app.get('/api/exchange-rate', async (req, res) => {
  try {
    // Since we only store one rate, findFirst will always get the current rate
    // Add retry logic for Neon connection issues
    let result;
    let retries = 3;
    
    while (retries > 0) {
      try {
        result = await prisma.exchangeRate.findFirst();
        break;
      } catch (error) {
        retries--;
        if (retries === 0) throw error;
        // Wait a bit before retrying (database might be waking up)
        await new Promise(resolve => setTimeout(resolve, 1000));
        console.log(`Retrying database connection... (${3 - retries}/3)`);
      }
    }
    
    if (!result) {
      return res.status(404).json({ error: 'No exchange rate found' });
    }

    res.json({
      rate: parseFloat(result.rate.toString()),
      lastUpdated: result.updatedAt
    });
  } catch (error) {
    console.error('Error fetching exchange rate:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      message: 'Unable to connect to database. Please try again.'
    });
  }
});

app.post('/api/exchange-rate', async (req, res) => {
  try {
    const { rate } = req.body;
    
    if (!rate || isNaN(rate) || rate <= 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Invalid exchange rate' 
      });
    }

    // Add retry logic for Neon connection issues
    let retries = 3;
    let success = false;
    
    while (retries > 0 && !success) {
      try {
        // Delete all existing rates to ensure only one rate exists
        await prisma.exchangeRate.deleteMany({});
        
        // Create the new rate (only one will exist)
        await prisma.exchangeRate.create({
          data: { rate: parseFloat(rate) }
        });
        
        success = true;
      } catch (error) {
        retries--;
        if (retries === 0) throw error;
        // Wait a bit before retrying (database might be waking up)
        await new Promise(resolve => setTimeout(resolve, 1000));
        console.log(`Retrying rate update... (${3 - retries}/3)`);
      }
    }

    res.json({ 
      success: true, 
      message: 'Exchange rate updated successfully' 
    });
  } catch (error) {
    console.error('Error updating exchange rate:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error. Unable to update rate.' 
    });
  }
});

app.get('/api/exchange-rate/history', async (req, res) => {
  try {
    // Since we only store one rate now, history will only show the current rate
    const result = await prisma.exchangeRate.findFirst();
    
    if (!result) {
      return res.json([]);
    }

    res.json([{
      id: result.id,
      rate: parseFloat(result.rate.toString()),
      created_at: result.createdAt
    }]);
  } catch (error) {
    console.error('Error fetching rate history:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Generate unique tracking number
app.get('/api/tracking/generate-id', async (req, res) => {
  try {
    // Generate a unique tracking ID with format SAS + 6 digits
    let trackingId;
    let isUnique = false;
    let attempts = 0;
    const maxAttempts = 10;

    while (!isUnique && attempts < maxAttempts) {
      // Generate 6-digit random number
      const randomNum = Math.floor(100000 + Math.random() * 900000);
      trackingId = `SAS${randomNum}`;
      
      // Check if this ID already exists
      const existingRecord = await prisma.trackingRecord.findUnique({
        where: { trackingId: trackingId }
      });
      
      if (!existingRecord) {
        isUnique = true;
      }
      
      attempts++;
    }

    if (!isUnique) {
      return res.status(500).json({ 
        success: false, 
        message: 'Unable to generate unique tracking ID. Please try again.' 
      });
    }

    res.json({ 
      success: true, 
      tracking_id: trackingId 
    });
  } catch (error) {
    console.error('Error generating tracking ID:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

// Tracking API Routes
app.get('/api/tracking/:trackingId', async (req, res) => {
  try {
    const { trackingId } = req.params;
    
    const record = await prisma.trackingRecord.findUnique({
      where: { trackingId: trackingId.toUpperCase() }
    });

    if (!record) {
      return res.status(404).json({ error: 'Tracking record not found' });
    }

    res.json({
      tracking_id: record.trackingId,
      customer_name: record.customerName,
      shipment_type: record.shipmentType,
      origin: record.origin,
      destination: record.destination,
      estimated_delivery: record.estimatedDelivery.toISOString().split('T')[0],
      current_status: record.currentStatus,
      status_history: record.statusHistory || []
    });
  } catch (error) {
    console.error('Error searching tracking record:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/tracking', async (req, res) => {
  try {
    const result = await prisma.trackingRecord.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        trackingId: true,
        customerName: true,
        shipmentType: true,
        origin: true,
        destination: true,
        estimatedDelivery: true,
        currentStatus: true,
        createdAt: true
      }
    });

    res.json(result.map(record => ({
      id: record.id,
      tracking_id: record.trackingId,
      customer_name: record.customerName,
      shipment_type: record.shipmentType,
      origin: record.origin,
      destination: record.destination,
      estimated_delivery: record.estimatedDelivery.toISOString().split('T')[0],
      current_status: record.currentStatus,
      created_at: record.createdAt
    })));
  } catch (error) {
    console.error('Error fetching tracking records:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/tracking', async (req, res) => {
  try {
    const { 
      tracking_id, 
      customer_name, 
      shipment_type, 
      origin, 
      destination, 
      estimated_delivery, 
      current_status 
    } = req.body;

    // Validate required fields
    if (!tracking_id || !customer_name || !shipment_type || !origin || !destination || !estimated_delivery || !current_status) {
      return res.status(400).json({ 
        success: false, 
        message: 'All fields are required' 
      });
    }

    // Create default status history
    const statusHistory = [
      { status: current_status, completed: true, date: new Date().toISOString().split('T')[0], time: new Date().toLocaleTimeString() }
    ];

    await prisma.trackingRecord.create({
      data: {
        trackingId: tracking_id.toUpperCase(),
        customerName: customer_name,
        shipmentType: shipment_type,
        origin: origin,
        destination: destination,
        estimatedDelivery: new Date(estimated_delivery),
        currentStatus: current_status,
        statusHistory: statusHistory
      }
    });

    res.json({ 
      success: true, 
      message: 'Tracking record created successfully' 
    });
  } catch (error) {
    console.error('Error creating tracking record:', error);
    if (error.code === 'P2002') { // Unique constraint violation
      res.status(400).json({ 
        success: false, 
        message: 'Tracking ID already exists' 
      });
    } else {
      res.status(500).json({ 
        success: false, 
        message: 'Internal server error' 
      });
    }
  }
});

app.put('/api/tracking/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { 
      tracking_id, 
      customer_name, 
      shipment_type, 
      origin, 
      destination, 
      estimated_delivery, 
      current_status 
    } = req.body;

    // Validate required fields
    if (!tracking_id || !customer_name || !shipment_type || !origin || !destination || !estimated_delivery || !current_status) {
      return res.status(400).json({ 
        success: false, 
        message: 'All fields are required' 
      });
    }

    // Get the current record to check if status has changed
    const currentRecord = await prisma.trackingRecord.findUnique({
      where: { id: parseInt(id) }
    });

    if (!currentRecord) {
      return res.status(404).json({ 
        success: false, 
        message: 'Tracking record not found' 
      });
    }

    // Check if status has changed
    const statusChanged = currentRecord.currentStatus !== current_status;
    let updatedStatusHistory = currentRecord.statusHistory || [];

    if (statusChanged) {
      // Add new status to history
      const newStatusEntry = {
        status: current_status,
        completed: true,
        date: new Date().toISOString().split('T')[0],
        time: new Date().toLocaleTimeString()
      };

      // Update existing status entries to mark them as completed
      updatedStatusHistory = updatedStatusHistory.map(entry => ({
        ...entry,
        completed: true
      }));

      // Add the new status entry
      updatedStatusHistory.push(newStatusEntry);
    }

    await prisma.trackingRecord.update({
      where: { id: parseInt(id) },
      data: {
        trackingId: tracking_id.toUpperCase(),
        customerName: customer_name,
        shipmentType: shipment_type,
        origin: origin,
        destination: destination,
        estimatedDelivery: new Date(estimated_delivery),
        currentStatus: current_status,
        statusHistory: updatedStatusHistory
      }
    });

    res.json({ 
      success: true, 
      message: 'Tracking record updated successfully' 
    });
  } catch (error) {
    console.error('Error updating tracking record:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

app.delete('/api/tracking/:id', async (req, res) => {
  try {
    const { id } = req.params;

    await prisma.trackingRecord.delete({
      where: { id: parseInt(id) }
    });

    res.json({ 
      success: true, 
      message: 'Tracking record deleted successfully' 
    });
  } catch (error) {
    console.error('Error deleting tracking record:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

// Rate Card API Routes
app.get('/api/rate-cards', async (req, res) => {
  try {
    const rateCards = await prisma.rateCard.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' }
    });

    res.json(rateCards.map(card => ({
      id: card.id,
      title: card.title,
      description: card.description,
      origin_country: card.originCountry,
      destination_country: card.destinationCountry,
      is_two_way: card.isTwoWay,
      service_type: card.serviceType,
      mode_of_shipment: card.modeOfShipment,
      rate_items: card.rateItems,
      exchange_rate: card.exchangeRate ? parseFloat(card.exchangeRate.toString()) : null,
      validity_period: card.validityPeriod,
      notes: card.notes,
      display_order: card.displayOrder,
      created_at: card.createdAt,
      updated_at: card.updatedAt
    })));
  } catch (error) {
    console.error('Error fetching rate cards:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/rate-cards/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const rateCard = await prisma.rateCard.findUnique({
      where: { id: parseInt(id) }
    });

    if (!rateCard) {
      return res.status(404).json({ error: 'Rate card not found' });
    }

    res.json({
      id: rateCard.id,
      title: rateCard.title,
      description: rateCard.description,
      origin_country: rateCard.originCountry,
      destination_country: rateCard.destinationCountry,
      is_two_way: rateCard.isTwoWay,
      service_type: rateCard.serviceType,
      mode_of_shipment: rateCard.modeOfShipment,
      rate_items: rateCard.rateItems,
      exchange_rate: rateCard.exchangeRate ? parseFloat(rateCard.exchangeRate.toString()) : null,
      validity_period: rateCard.validityPeriod,
      notes: rateCard.notes,
      is_active: rateCard.isActive,
      display_order: rateCard.displayOrder,
      created_at: rateCard.createdAt,
      updated_at: rateCard.updatedAt
    });
  } catch (error) {
    console.error('Error fetching rate card:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/admin/rate-cards', async (req, res) => {
  try {
    const rateCards = await prisma.rateCard.findMany({
      orderBy: { displayOrder: 'asc' }
    });

    res.json(rateCards.map(card => ({
      id: card.id,
      title: card.title,
      description: card.description,
      origin_country: card.originCountry,
      destination_country: card.destinationCountry,
      is_two_way: card.isTwoWay,
      service_type: card.serviceType,
      mode_of_shipment: card.modeOfShipment,
      rate_items: card.rateItems,
      exchange_rate: card.exchangeRate ? parseFloat(card.exchangeRate.toString()) : null,
      validity_period: card.validityPeriod,
      notes: card.notes,
      is_active: card.isActive,
      display_order: card.displayOrder,
      created_at: card.createdAt,
      updated_at: card.updatedAt
    })));
  } catch (error) {
    console.error('Error fetching rate cards:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/rate-cards', async (req, res) => {
  try {
    const {
      title,
      description,
      origin_country,
      destination_country,
      is_two_way,
      service_type,
      mode_of_shipment,
      rate_items,
      exchange_rate,
      validity_period,
      notes,
      is_active,
      display_order
    } = req.body;

    if (!title || !origin_country || !destination_country || !service_type || !mode_of_shipment) {
      return res.status(400).json({
        success: false,
        message: 'Title, origin country, destination country, service type, and mode of shipment are required'
      });
    }

    const rateCard = await prisma.rateCard.create({
      data: {
        title,
        description: description || null,
        originCountry: origin_country,
        destinationCountry: destination_country,
        isTwoWay: is_two_way || false,
        serviceType: service_type,
        modeOfShipment: mode_of_shipment,
        rateItems: rate_items || [],
        exchangeRate: exchange_rate ? parseFloat(exchange_rate) : null,
        validityPeriod: validity_period || null,
        notes: notes || null,
        isActive: is_active !== undefined ? is_active : true,
        displayOrder: display_order || 0
      }
    });

    res.json({
      success: true,
      message: 'Rate card created successfully',
      rate_card: {
        id: rateCard.id,
        title: rateCard.title,
        description: rateCard.description,
        origin_country: rateCard.originCountry,
        destination_country: rateCard.destinationCountry,
        is_two_way: rateCard.isTwoWay,
        service_type: rateCard.serviceType,
        mode_of_shipment: rateCard.modeOfShipment,
        rate_items: rateCard.rateItems,
        exchange_rate: rateCard.exchangeRate ? parseFloat(rateCard.exchangeRate.toString()) : null,
        validity_period: rateCard.validityPeriod,
        notes: rateCard.notes,
        is_active: rateCard.isActive,
        display_order: rateCard.displayOrder
      }
    });
  } catch (error) {
    console.error('Error creating rate card:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.put('/api/admin/rate-cards/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      origin_country,
      destination_country,
      is_two_way,
      service_type,
      mode_of_shipment,
      rate_items,
      exchange_rate,
      validity_period,
      notes,
      is_active,
      display_order
    } = req.body;

    if (!title || !origin_country || !destination_country || !service_type || !mode_of_shipment) {
      return res.status(400).json({
        success: false,
        message: 'Title, origin country, destination country, service type, and mode of shipment are required'
      });
    }

    const existingCard = await prisma.rateCard.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingCard) {
      return res.status(404).json({
        success: false,
        message: 'Rate card not found'
      });
    }

    const rateCard = await prisma.rateCard.update({
      where: { id: parseInt(id) },
      data: {
        title,
        description: description !== undefined ? description : existingCard.description,
        originCountry: origin_country,
        destinationCountry: destination_country,
        isTwoWay: is_two_way !== undefined ? is_two_way : existingCard.isTwoWay,
        serviceType: service_type,
        modeOfShipment: mode_of_shipment,
        rateItems: rate_items !== undefined ? rate_items : existingCard.rateItems,
        exchangeRate: exchange_rate !== undefined ? (exchange_rate ? parseFloat(exchange_rate) : null) : existingCard.exchangeRate,
        validityPeriod: validity_period !== undefined ? validity_period : existingCard.validityPeriod,
        notes: notes !== undefined ? notes : existingCard.notes,
        isActive: is_active !== undefined ? is_active : existingCard.isActive,
        displayOrder: display_order !== undefined ? display_order : existingCard.displayOrder
      }
    });

    res.json({
      success: true,
      message: 'Rate card updated successfully',
      rate_card: {
        id: rateCard.id,
        title: rateCard.title,
        description: rateCard.description,
        origin_country: rateCard.originCountry,
        destination_country: rateCard.destinationCountry,
        is_two_way: rateCard.isTwoWay,
        service_type: rateCard.serviceType,
        mode_of_shipment: rateCard.modeOfShipment,
        rate_items: rateCard.rateItems,
        exchange_rate: rateCard.exchangeRate ? parseFloat(rateCard.exchangeRate.toString()) : null,
        validity_period: rateCard.validityPeriod,
        notes: rateCard.notes,
        is_active: rateCard.isActive,
        display_order: rateCard.displayOrder
      }
    });
  } catch (error) {
    console.error('Error updating rate card:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.delete('/api/admin/rate-cards/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const existingCard = await prisma.rateCard.findUnique({
      where: { id: parseInt(id) }
    });

    if (!existingCard) {
      return res.status(404).json({
        success: false,
        message: 'Rate card not found'
      });
    }

    await prisma.rateCard.delete({
      where: { id: parseInt(id) }
    });

    res.json({
      success: true,
      message: 'Rate card deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting rate card:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Start server
const startServer = async () => {
  await initializeDatabase();
  
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`API endpoints available at http://localhost:${PORT}/api`);
  });
};

startServer().catch(console.error);

