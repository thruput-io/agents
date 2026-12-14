namespace Orders;

public sealed record PaymentReceipt(string ReferenceId);

public sealed class PaymentClient
{
    public PaymentReceipt Charge(PaymentReceipt receipt) => receipt;
}
