import PDFDocument from 'pdfkit';
import type { PaymentDetail } from '@autodesk/shared-types';

export class PaymentReceiptPdfService {
  public static async generateReceiptBuffer(payment: PaymentDetail): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Payment Receipt - ${payment.receiptNumber}`,
          Author: 'AutoDesk DMS Sultanpur',
          Subject: 'Official Dealership Payment Receipt',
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
        .fillColor('#0f172a')
        .text('AUTODESK DEALERSHIP SULTANPUR', { align: 'center' });
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#475569')
        .text('Authorised Auto-Rickshaw & E-Rickshaw Sales & Service', { align: 'center' });
      doc
        .fontSize(9)
        .text('Civil Lines, Main Road, Sultanpur, Uttar Pradesh - 228001', { align: 'center' });
      doc.text('Phone: +91 98765 43210 | GSTIN: 09AAACA1234A1Z5 | State: Uttar Pradesh (09)', {
        align: 'center',
      });
      doc.moveDown(0.5);

      // Horizontal Divider
      doc.strokeColor('#0284c7').lineWidth(1.5).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.5);

      // Receipt Title & Reversal Banner if reversed
      const isReversed = payment.paymentStatus === 'REVERSED';
      if (isReversed) {
        doc
          .fontSize(13)
          .font('Helvetica-Bold')
          .fillColor('#dc2626')
          .text('*** PAYMENT TRANSACTION REVERSED / CANCELLED ***', { align: 'center' });
        doc.moveDown(0.2);
      }

      doc
        .fontSize(14)
        .font('Helvetica-Bold')
        .fillColor('#0284c7')
        .text('OFFICIAL PAYMENT RECEIPT', { align: 'center' });
      doc.fillColor('#000000');
      doc.moveDown(0.6);

      // Top Grid: Receipt Info & Customer Info
      const gridTop = doc.y;

      // Left Column: Receipt particulars
      doc.fontSize(9).font('Helvetica-Bold').text('RECEIPT PARTICULARS:', 40, gridTop);
      doc.font('Helvetica');
      doc.text(`Receipt No: ${payment.receiptNumber}`, 40, gridTop + 14);
      doc.text(`Payment Code: ${payment.paymentCode}`, 40, gridTop + 26);
      doc.text(
        `Payment Date: ${new Date(payment.paymentDate).toLocaleDateString('en-IN')}`,
        40,
        gridTop + 38,
      );
      doc.text(`Payment Method: ${payment.paymentMethod}`, 40, gridTop + 50);
      if (payment.transactionReference) {
        doc.text(`Transaction Ref: ${payment.transactionReference}`, 40, gridTop + 62);
      }
      doc.text(
        `Status: ${payment.paymentStatus}`,
        40,
        gridTop + (payment.transactionReference ? 74 : 62),
      );

      // Right Column: Customer & Sale particulars
      doc.fontSize(9).font('Helvetica-Bold').text('CUSTOMER & VEHICLE DETAILS:', 310, gridTop);
      doc.font('Helvetica');
      doc.text(`Customer Name: ${payment.customerName}`, 310, gridTop + 14);
      doc.text(`Contact: ${payment.customerPhone}`, 310, gridTop + 26);
      doc.text(`Sale Reference: ${payment.saleCode}`, 310, gridTop + 38);
      if (payment.saleInvoiceNumber) {
        doc.text(`Tax Invoice No: ${payment.saleInvoiceNumber}`, 310, gridTop + 50);
      }
      if (payment.vehicleModelName) {
        doc.text(`Vehicle: ${payment.vehicleModelName}`, 310, gridTop + 62);
      }
      if (payment.chassisNumber) {
        doc.text(`Chassis No: ${payment.chassisNumber}`, 310, gridTop + 74);
      }

      const nextY = Math.max(gridTop + 90, doc.y + 70);
      doc.y = nextY;
      doc.moveDown(0.5);

      // Financial Details Box
      const boxTop = doc.y;
      doc.rect(40, boxTop, 515, 65).fillAndStroke('#f8fafc', '#cbd5e1');
      doc.fillColor('#000000');

      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('PAYMENT SUMMARY', 55, boxTop + 10);
      doc.font('Helvetica').fontSize(9);
      doc.text(`Payment Purpose: ${payment.paymentPurpose.replace(/_/g, ' ')}`, 55, boxTop + 26);
      if (payment.planCode) {
        doc.text(`Financing Plan: ${payment.planCode}`, 55, boxTop + 40);
      }

      // Large Amount Received
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .fillColor(isReversed ? '#dc2626' : '#16a34a')
        .text(`₹ ${payment.paymentAmount.toLocaleString('en-IN')}`, 350, boxTop + 16, {
          align: 'right',
          width: 190,
        });

      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#64748b')
        .text('AMOUNT RECEIVED', 350, boxTop + 40, { align: 'right', width: 190 });

      doc.fillColor('#000000');
      doc.y = boxTop + 75;
      doc.moveDown(0.5);

      // Allocations Table if installments exist
      if (payment.allocations && payment.allocations.length > 0) {
        doc.fontSize(10).font('Helvetica-Bold').text('INSTALLMENT ALLOCATION SCHEDULE:');
        doc.moveDown(0.3);

        const tableTop = doc.y;
        doc.rect(40, tableTop, 515, 20).fill('#e2e8f0');
        doc.fillColor('#1e293b').fontSize(8).font('Helvetica-Bold');
        doc.text('INSTALLMENT NO.', 50, tableTop + 5);
        doc.text('ALLOCATION DATE', 180, tableTop + 5);
        doc.text('ALLOCATED AMOUNT (₹)', 410, tableTop + 5, { align: 'right', width: 130 });

        let rowY = tableTop + 20;
        doc.font('Helvetica').fontSize(8).fillColor('#000000');

        for (const alloc of payment.allocations) {
          doc.rect(40, rowY, 515, 18).stroke('#f1f5f9');
          doc.text(`Installment #${alloc.installmentNumber}`, 50, rowY + 5);
          doc.text(new Date(alloc.allocationDate).toLocaleDateString('en-IN'), 180, rowY + 5);
          doc.text(`₹ ${alloc.allocatedAmount.toLocaleString('en-IN')}`, 410, rowY + 5, {
            align: 'right',
            width: 130,
          });
          rowY += 18;
        }

        doc.y = rowY + 10;
      }

      if (payment.notes) {
        doc.moveDown(0.5);
        doc.fontSize(8).font('Helvetica-Bold').text('COLLECTION NOTES:');
        doc.font('Helvetica').fontSize(8).text(payment.notes);
      }

      if (isReversed && payment.reversalReason) {
        doc.moveDown(0.5);
        doc.fontSize(8).font('Helvetica-Bold').fillColor('#dc2626').text('REVERSAL PARTICULARS:');
        doc.font('Helvetica').fontSize(8).text(`Reason: ${payment.reversalReason}`);
        if (payment.reversedAt) {
          doc.text(`Reversed Date: ${new Date(payment.reversedAt).toLocaleDateString('en-IN')}`);
        }
        doc.fillColor('#000000');
      }

      // Terms & Conditions & Signatures at bottom
      const footerTop = 710;
      doc.fontSize(7).font('Helvetica-Bold').text('TERMS & CONDITIONS:', 40, footerTop);
      doc.font('Helvetica').fontSize(6.5).fillColor('#475569');
      doc.text(
        '1. This receipt is an official acknowledgment of payment received by AutoDesk DMS Sultanpur.',
        40,
        footerTop + 10,
      );
      doc.text(
        '2. Payments made via Cheque are subject to realization. Receipts are valid only after funds clear.',
        40,
        footerTop + 18,
      );
      doc.text(
        '3. For installment-based sales, failure to pay installments on or before due dates may attract overdue interest.',
        40,
        footerTop + 26,
      );
      doc.text(
        '4. All disputes are subject to the exclusive jurisdiction of courts in Sultanpur, Uttar Pradesh.',
        40,
        footerTop + 34,
      );

      // Signatures
      doc.fillColor('#000000');
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('COLLECTED BY:', 40, footerTop + 55);
      doc
        .font('Helvetica')
        .fontSize(8)
        .text(payment.collectedBy.name, 40, footerTop + 67);

      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .text('FOR AUTODESK DEALERSHIP:', 380, footerTop + 55, { align: 'right', width: 175 });
      doc
        .font('Helvetica')
        .fontSize(7)
        .text('Authorised Signatory', 380, footerTop + 85, { align: 'right', width: 175 });

      doc.end();
    });
  }
}
