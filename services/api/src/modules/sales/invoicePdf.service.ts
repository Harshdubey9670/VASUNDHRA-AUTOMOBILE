import PDFDocument from 'pdfkit';
import type { SaleDetail } from '@autodesk/shared-types';

export class InvoicePdfService {
  public static async generateInvoiceBuffer(sale: SaleDetail): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Tax Invoice - ${sale.invoiceNumber || sale.saleCode}`,
          Author: sale.dealershipSnapshot.legalName,
          Subject: 'Dealership Vehicle Tax Invoice',
        },
      });

      const buffers: Buffer[] = [];
      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', (err) => reject(err));

      // Header: Dealership Details
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .text(sale.dealershipSnapshot.legalName.toUpperCase(), { align: 'center' });
      doc
        .fontSize(10)
        .font('Helvetica')
        .text(sale.dealershipSnapshot.tradeName, { align: 'center' });
      doc.fontSize(9).text(sale.dealershipSnapshot.address, { align: 'center' });
      doc.text(
        `Phone: ${sale.dealershipSnapshot.phone} | Email: ${sale.dealershipSnapshot.email} | GSTIN: ${sale.dealershipSnapshot.gstin}`,
        { align: 'center' },
      );
      doc.moveDown(0.5);

      // Horizontal Line
      doc.strokeColor('#0284c7').lineWidth(1.5).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.5);

      // Invoice Title
      doc
        .fontSize(14)
        .font('Helvetica-Bold')
        .fillColor('#0369a1')
        .text('TAX INVOICE', { align: 'center' });
      doc.fillColor('#000000');
      doc.moveDown(0.5);

      // Invoice & Customer Info Grid
      const gridTop = doc.y;
      doc.fontSize(9).font('Helvetica-Bold').text('INVOICE DETAILS:', 40, gridTop);
      doc.font('Helvetica');
      doc.text(`Invoice No: ${sale.invoiceNumber || 'DRAFT / UNCONFIRMED'}`, 40, gridTop + 14);
      doc.text(`Date: ${new Date(sale.invoiceDate).toLocaleDateString('en-IN')}`, 40, gridTop + 26);
      doc.text(`Sale Reference: ${sale.saleCode}`, 40, gridTop + 38);
      doc.text(
        `Place of Supply: ${sale.customerSnapshot.state} (${sale.customerSnapshot.stateCode})`,
        40,
        gridTop + 50,
      );

      doc.font('Helvetica-Bold').text('BILL TO (CUSTOMER):', 300, gridTop);
      doc.font('Helvetica');
      doc.text(`Name: ${sale.customerSnapshot.fullName}`, 300, gridTop + 14);
      if (sale.customerSnapshot.businessName) {
        doc.text(`Business: ${sale.customerSnapshot.businessName}`, 300, gridTop + 26);
      }
      doc.text(`Phone: ${sale.customerSnapshot.phone}`, 300, gridTop + 38);
      doc.text(
        `Address: ${sale.customerSnapshot.addressLine || 'Sultanpur, UP'}`,
        300,
        gridTop + 50,
      );
      doc.text(
        `State: ${sale.customerSnapshot.state} - ${sale.customerSnapshot.pincode}`,
        300,
        gridTop + 62,
      );
      if (sale.customerSnapshot.gstin) {
        doc.text(`Customer GSTIN: ${sale.customerSnapshot.gstin}`, 300, gridTop + 74);
      }

      doc.y = Math.max(gridTop + 88, doc.y + 10);
      doc.moveDown(0.5);

      // Vehicle Particulars Section
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#0369a1').text('VEHICLE PARTICULARS:');
      doc.fillColor('#000000');
      doc.strokeColor('#e2e8f0').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.3);

      const vTop = doc.y;
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('Make & Model:', 40, vTop);
      doc.text('Vehicle Category:', 220, vTop);
      doc.text('Colour:', 420, vTop);

      doc.font('Helvetica');
      doc.text(
        `${sale.vehicleSnapshot.brand} ${sale.vehicleSnapshot.modelName} (${sale.vehicleSnapshot.variant})`,
        40,
        vTop + 12,
      );
      doc.text(
        `${sale.vehicleSnapshot.vehicleType} [${sale.vehicleSnapshot.fuelType}]`,
        220,
        vTop + 12,
      );
      doc.text(`${sale.vehicleSnapshot.colour}`, 420, vTop + 12);

      const vTop2 = vTop + 28;
      doc.font('Helvetica-Bold');
      doc.text('Chassis / VIN:', 40, vTop2);
      if (sale.vehicleSnapshot.engineNumber) {
        doc.text('Engine Number:', 220, vTop2);
      } else if (sale.vehicleSnapshot.motorNumber) {
        doc.text('Motor Number:', 220, vTop2);
      }
      doc.text('Manufacturing Year:', 420, vTop2);

      doc.font('Helvetica');
      doc.text(sale.vehicleSnapshot.chassisNumber, 40, vTop2 + 12);
      doc.text(
        sale.vehicleSnapshot.engineNumber || sale.vehicleSnapshot.motorNumber || 'N/A',
        220,
        vTop2 + 12,
      );
      doc.text(String(sale.vehicleSnapshot.manufacturingYear), 420, vTop2 + 12);

      doc.y = vTop2 + 32;
      doc.moveDown(0.5);

      // Financial Line Items & Tax Breakdown Table
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .fillColor('#0369a1')
        .text('FINANCIAL PARTICULARS & TAX COMPUTATION:');
      doc.fillColor('#000000');
      doc.strokeColor('#e2e8f0').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.3);

      const tableTop = doc.y;
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('Description', 40, tableTop);
      doc.text('HSN', 240, tableTop);
      doc.text('Rate', 310, tableTop);
      doc.text('Taxable (Rs)', 380, tableTop, { width: 70, align: 'right' });
      doc.text('Total (Rs)', 480, tableTop, { width: 75, align: 'right' });

      doc
        .strokeColor('#cbd5e1')
        .lineWidth(0.5)
        .moveTo(40, tableTop + 14)
        .lineTo(555, tableTop + 14)
        .stroke();

      let rowY = tableTop + 18;
      doc.font('Helvetica');
      doc.text(`${sale.vehicleSnapshot.brand} ${sale.vehicleSnapshot.modelName}`, 40, rowY);
      doc.text(sale.taxRuleSnapshot.hsnCode || '8703', 240, rowY);
      doc.text(`${sale.taxRuleSnapshot.taxRate}%`, 310, rowY);
      doc.text(sale.taxableAmount.toFixed(2), 380, rowY, { width: 70, align: 'right' });
      doc.text((sale.vehiclePrice - sale.discountAmount).toFixed(2), 480, rowY, {
        width: 75,
        align: 'right',
      });

      rowY += 16;
      if (sale.additionalCharges > 0) {
        doc.text('Additional Dealer Charges', 40, rowY);
        doc.text('9997', 240, rowY);
        doc.text(`${sale.taxRuleSnapshot.taxRate}%`, 310, rowY);
        doc.text(sale.additionalCharges.toFixed(2), 380, rowY, { width: 70, align: 'right' });
        doc.text(sale.additionalCharges.toFixed(2), 480, rowY, { width: 75, align: 'right' });
        rowY += 16;
      }

      // Summary lines
      doc.strokeColor('#e2e8f0').lineWidth(0.5).moveTo(300, rowY).lineTo(555, rowY).stroke();
      rowY += 6;

      const summaryLines = [
        { label: 'Total Taxable Value:', value: `Rs. ${sale.taxableAmount.toFixed(2)}` },
      ];

      if (sale.taxRuleSnapshot.isInterState) {
        summaryLines.push({
          label: `IGST (${sale.igstRate}%):`,
          value: `Rs. ${sale.igstAmount.toFixed(2)}`,
        });
      } else {
        summaryLines.push(
          { label: `CGST (${sale.cgstRate}%):`, value: `Rs. ${sale.cgstAmount.toFixed(2)}` },
          { label: `SGST (${sale.sgstRate}%):`, value: `Rs. ${sale.sgstAmount.toFixed(2)}` },
        );
      }

      if (sale.roundOff !== 0) {
        summaryLines.push({ label: 'Round-off:', value: `Rs. ${sale.roundOff.toFixed(2)}` });
      }

      summaryLines.push({
        label: 'Grand Total (Rounded):',
        value: `Rs. ${sale.grandTotal.toFixed(2)}`,
      });

      for (const line of summaryLines) {
        doc.font(line.label.includes('Grand Total') ? 'Helvetica-Bold' : 'Helvetica');
        doc.text(line.label, 300, rowY, { width: 150, align: 'right' });
        doc.text(line.value, 460, rowY, { width: 95, align: 'right' });
        rowY += 14;
      }

      doc.y = rowY + 10;
      doc.moveDown(0.5);

      // Payment Breakdown Box
      const pTop = doc.y;
      doc.rect(40, pTop, 515, 45).fillAndStroke('#f8fafc', '#e2e8f0');
      doc.fillColor('#000000');
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('PAYMENT SUMMARY:', 50, pTop + 8);
      doc.font('Helvetica').fontSize(9);
      doc.text(`Plan: ${sale.paymentPlan.replace(/_/g, ' ')}`, 50, pTop + 22);
      doc.text(
        `Amount Paid at Sale: Rs. ${sale.amountPaidAtSale.toFixed(2)} (${sale.paymentMode})`,
        180,
        pTop + 22,
      );
      doc.text(`Balance Outstanding: Rs. ${sale.balanceAmount.toFixed(2)}`, 400, pTop + 22);

      doc.y = pTop + 55;
      doc.moveDown(0.5);

      // Terms and conditions & Signatures
      doc.fontSize(8).font('Helvetica-Bold').text('TERMS & CONDITIONS:');
      doc.font('Helvetica').fontSize(7);
      doc.text('1. Goods once sold will not be taken back or exchanged.');
      doc.text('2. Manufacturer warranty terms apply as per manufacturer policy.');
      doc.text(
        '3. Any dispute arising out of this transaction will be subject to Sultanpur, Uttar Pradesh jurisdiction only.',
      );
      doc.moveDown(1.5);

      // Signatures
      const sigTop = doc.y + 15;
      doc.strokeColor('#94a3b8').lineWidth(0.5);
      doc.moveTo(40, sigTop).lineTo(200, sigTop).stroke();
      doc.moveTo(395, sigTop).lineTo(555, sigTop).stroke();

      doc.fontSize(8).font('Helvetica');
      doc.text('Customer Signature & Date', 40, sigTop + 4, { width: 160, align: 'center' });
      doc.text('Authorized Signatory\n(For Dealership)', 395, sigTop + 4, {
        width: 160,
        align: 'center',
      });

      doc.end();
    });
  }
}
