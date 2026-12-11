using System.Buffers.Text;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using backend.Services.Interfaces;

namespace backend.Services;

// Sends through the Gmail API over HTTPS, because Render's free plan blocks the normal email (SMTP) ports.
public class GmailEmailSender : IEmailSender
{
    private readonly HttpClient _httpClient;
    private readonly IConfiguration _configuration;

    public GmailEmailSender(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _configuration = configuration;
    }

    public async Task SendAsync(string toAddress, string subject, string body)
    {
        var email =
            $"From: {_configuration["Gmail:User"]}\r\n" +
            $"To: {toAddress}\r\n" +
            $"Subject: {subject}\r\n" +
            "MIME-Version: 1.0\r\n" +
            "Content-Type: text/plain; charset=utf-8\r\n" +
            "Content-Transfer-Encoding: 8bit\r\n" +
            "\r\n" +
            body.ReplaceLineEndings("\r\n");

        var raw = Base64Url.EncodeToString(Encoding.UTF8.GetBytes(email));

        var request = new HttpRequestMessage(HttpMethod.Post, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await GetAccessTokenAsync());
        request.Content = JsonContent.Create(new { raw });

        var response = await _httpClient.SendAsync(request);
        response.EnsureSuccessStatusCode();
    }

    private async Task<string> GetAccessTokenAsync()
    {
        var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = _configuration["Gmail:ClientId"]!,
            ["client_secret"] = _configuration["Gmail:ClientSecret"]!,
            ["refresh_token"] = _configuration["Gmail:RefreshToken"]!,
            ["grant_type"] = "refresh_token"
        });

        var response = await _httpClient.PostAsync("https://oauth2.googleapis.com/token", form);
        response.EnsureSuccessStatusCode();
        var token = await response.Content.ReadFromJsonAsync<JsonElement>();
        return token.GetProperty("access_token").GetString()!;
    }
}
