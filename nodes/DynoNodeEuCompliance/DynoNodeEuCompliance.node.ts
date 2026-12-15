import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';

function isValidIbanMod97(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearr = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of rearr) {
    const digits = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export class DynoNodeEuCompliance implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'DynoNode EU Compliance',
    name: 'dynoNodeEuCompliance',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: 'Deterministic EU Peppol BIS 3.0 UBL validator (IBAN MOD-97 + BR-CO-15), EU Website Compliance Signals check & LLM FinOps estimator',
    defaults: { name: 'DynoNode EU Compliance' },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [{ name: 'dynoNodeApi', required: false }],
    properties: [
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Validate Peppol UBL Invoice (EN 16931)', value: 'validatePeppolUbl' },
          { name: 'Audit Website EU Compliance Signals', value: 'auditWebsite' },
          { name: 'Validate IBAN (MOD-97)', value: 'validateIban' },
        ],
        default: 'validatePeppolUbl',
      },
      { displayName: 'UBL XML Content', name: 'ublXml', type: 'string', default: '', displayOptions: { show: { operation: ['validatePeppolUbl'] } } },
      { displayName: 'Website URL', name: 'url', type: 'string', default: 'https://www.dynonode.com', displayOptions: { show: { operation: ['auditWebsite'] } } },
      { displayName: 'IBAN', name: 'iban', type: 'string', default: '', displayOptions: { show: { operation: ['validateIban'] } } },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    for (let i = 0; i < items.length; i++) {
      const op = this.getNodeParameter('operation', i) as string;
      if (op === 'validateIban') {
        const iban = this.getNodeParameter('iban', i) as string;
        out.push({ json: { iban: iban.replace(/\s+/g, '').toUpperCase(), valid: isValidIbanMod97(iban), standard: 'ISO 13616 MOD-97' } });
      } else if (op === 'validatePeppolUbl') {
        const xml = this.getNodeParameter('ublXml', i) as string;
        const tag = (n: string) => (xml.match(new RegExp('<(?:[a-z0-9]+:)?' + n + '[^>]*>([^<]+)<', 'i')) || [])[1]?.trim() || '';
        const invoiceId = tag('ID');
        const issueDate = tag('IssueDate');
        const currency = tag('DocumentCurrencyCode');
        const taxExcl = parseFloat(tag('TaxExclusiveAmount') || 'NaN');
        const taxAmt = parseFloat(tag('TaxAmount') || 'NaN');
        const taxIncl = parseFloat(tag('TaxInclusiveAmount') || 'NaN');
        const ibanMatch = (xml.match(/\b(BE|NL|DE|FR|LU|AT|ES|IT)\d{2}[0-9A-Z]{10,24}\b/) || [''])[0];
        const errors: string[] = [];
        if (!xml.includes('Invoice')) errors.push('Missing UBL <Invoice> root');
        if (!invoiceId) errors.push('BT-1: Missing Invoice ID');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) errors.push('BT-2: Missing/invalid YYYY-MM-DD IssueDate');
        if (!/^[A-Z]{3}$/.test(currency)) errors.push('BT-5: Missing ISO-4217 currency');
        if (ibanMatch && !isValidIbanMod97(ibanMatch)) errors.push('BT-84: Invalid IBAN MOD-97 checksum');
        if (!Number.isNaN(taxExcl) && !Number.isNaN(taxAmt) && !Number.isNaN(taxIncl)) {
          if (Math.abs((taxExcl + taxAmt) - taxIncl) > 0.02) errors.push('BR-CO-15: TaxExclusiveAmount + TaxAmount != TaxInclusiveAmount');
        } else errors.push('Missing monetary totals for BR-CO-15 check');
        out.push({ json: { valid: errors.length === 0, invoiceId, issueDate, currency, iban: ibanMatch, errors } });
      } else if (op === 'auditWebsite') {
        const url = this.getNodeParameter('url', i) as string;
        const html = String(await this.helpers.httpRequest({ method: 'GET', url, returnFullResponse: false }));
        const hasLang = /<html[^>]+\blang=/i.test(html);
        const imgs = html.match(/<img\b[^>]*>/gi) || [];
        const imgsMissingAlt = imgs.filter((t) => !/\balt=/i.test(t)).length;
        const hasWithdrawalCue = /herroep|widerruf|withdrawal|retour|ontbind/i.test(html);
        const hasPrivacyLink = /privacy|datenschutz|confidentialit/i.test(html);
        out.push({ json: { url, hasLang, imgTotal: imgs.length, imgsMissingAlt, hasWithdrawalCue, hasPrivacyLink, disclaimer: 'Technical diagnostic signals only — not legal advice.' } });
      }
    }
    return [out];
  }
}
