using System.Collections.Concurrent;
using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;

namespace SkillBridge.API.Authentication;

public sealed class GoogleNonceStore
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<string, DateTimeOffset> _nonces = new(StringComparer.Ordinal);

    public string Create()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var entry in _nonces)
        {
            if (entry.Value <= now)
            {
                _nonces.TryRemove(entry.Key, out _);
            }
        }

        var nonce = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        _nonces[nonce] = now.Add(Lifetime);
        return nonce;
    }

    public bool Consume(string nonce)
    {
        return _nonces.TryRemove(nonce, out var expiresAt) &&
               expiresAt > DateTimeOffset.UtcNow;
    }
}
