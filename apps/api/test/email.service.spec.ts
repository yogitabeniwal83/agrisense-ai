import { ConfigService } from '@nestjs/config';
import { EmailService } from '../src/modules/email/email.service';

describe('EmailService', () => {
  it('sends an organization invitation with the exact acceptance token', async () => {
    const service = new EmailService(
      new ConfigService({
        email: {
          host: 'smtp.example.test',
          port: 587,
          secure: false,
          user: 'smtp-user',
          password: 'smtp-password',
          from: 'AgriSense AI <no-reply@example.test>',
          frontendUrl: 'http://localhost:3000',
        },
      }),
    );
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'test-message' });
    Object.defineProperty(service, 'transporter', { value: { sendMail } });
    const token = '123e4567-e89b-42d3-a456-426614174000.invitation_secret';

    await service.sendOrganizationInvitation({
      to: 'member@example.test',
      organizationName: 'Green Valley Farm',
      inviterName: 'Asha Farmer',
      roleName: 'Farm Manager',
      token,
      expiresAt: new Date('2030-01-02T12:00:00.000Z'),
    });

    const message = sendMail.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
      html: string;
    };
    const expectedUrl = `http://localhost:3000/accept-invitation?token=${token}`;
    expect(message).toMatchObject({
      to: 'member@example.test',
      subject: 'You are invited to join Green Valley Farm on AgriSense AI',
    });
    expect(message.text).toContain(expectedUrl);
    expect(message.text).toContain('Asha Farmer');
    expect(message.text).toContain('Farm Manager');
    expect(message.html).toContain(expectedUrl);
    expect(message.html).toContain('Accept invitation');
  });
});
