// print-ticket.js
const ThermalPrinter = require('node-thermal-printer').printer;
const PrinterTypes = require('node-thermal-printer').types;

async function printTicket(ticket, count, note, service_name, dateni, timeni, client_name) {
  const printer = new ThermalPrinter({
    type: PrinterTypes.EPSON,
    interface: 'printer:POS-80', // Windows shared printer name
    removeSpecialCharacters: false,
    lineCharacter: '-',
    options: {
      timeout: 5000,
    },
  });

  // Format date like "Sat, Oct 25, 2025"
  const formattedDate = new Date(dateni).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  printer.alignCenter();
  printer.bold(true);
  printer.setTextDoubleHeight();
  printer.setTextDoubleWidth();
  printer.println('CARD BANK');
  printer.println('GASAN BRANCH');

  printer.setTextNormal();
  printer.println(`${formattedDate} ${timeni}`);

  printer.alignCenter();
  printer.drawLine(); // Equivalent to "____________________"
  printer.newLine();

  printer.alignCenter();
  printer.bold(true);
  printer.setTextDoubleHeight();
  printer.setTextDoubleWidth();
  printer.setTextSize(4, 4); // Adjusted for large text (node-thermal-printer supports 0-7 scale)
  printer.print(ticket);
  printer.print(`${count}\n\n`);

  printer.setTextSize(2, 1);
  printer.bold(true);
  printer.println(`${service_name}`);
  printer.println(`${note}`);

  printer.newLine();
  printer.setTextSize(1, 1);
  printer.alignCenter();
  printer.println('This Ticket is valid only on the day it is dispensed.\n\n');

  printer.newLine(2);
  printer.cut();

  try {
    await printer.execute();
    console.log('Print done!');
    return { success: true };
  } catch (error) {
    console.error('Print failed:', error);
    throw error;
  }
}

module.exports = printTicket;