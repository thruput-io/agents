namespace Orders;

public sealed class OrderService
{
    public string Summarize(string orderId) => $"Order:{orderId}";
}
