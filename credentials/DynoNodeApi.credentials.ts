import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

export class DynoNodeApi implements ICredentialType {
  name = 'dynoNodeApi';
  displayName = 'DynoNode EU Compliance API';
  documentationUrl = 'https://wcag.dynonode.com';
  properties: INodeProperties[] = [
    {
      displayName: 'API Key (Optional for local UBL/IBAN validation; required for Pro Cloud Batch API)',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
    },
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://wcag.dynonode.com',
    },
  ];
  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: { headers: { 'X-DynoNode-Key': '={{$credentials.apiKey}}' } },
  };
  test: ICredentialTestRequest = {
    request: { baseURL: '={{$credentials.baseUrl}}', url: '/robots.txt', method: 'GET' },
  };
}
