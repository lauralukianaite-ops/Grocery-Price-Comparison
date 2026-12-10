using System.Net;
using System.Net.Mail;
using backend.Services.Interfaces;

namespace backend.Services;

public class SmtpEmailSender : IEmailSender
{
    private readonly IConfiguration _configuration;

    public SmtpEmailSender(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public async Task SendAsync(string toAddress, string subject, string body)
    {
        var user = _configuration["Smtp:User"]!;
        var password = _configuration["Smtp:Password"]!;
        var host = _configuration["Smtp:Host"]!;
        var port = int.Parse(_configuration["Smtp:Port"]!);

        using var client = new SmtpClient(host, port);
        client.EnableSsl = true;
        client.Credentials = new NetworkCredential(user, password);

        using var message = new MailMessage(user, toAddress, subject, body);
        await client.SendMailAsync(message);
    }
}
