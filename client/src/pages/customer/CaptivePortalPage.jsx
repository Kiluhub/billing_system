import { useEffect, useRef, useState } from 'react';
import md5 from 'blueimp-md5';
import { useParams } from 'react-router-dom';
import api, { extractApiError } from '../../services/api';
import { Button } from '../../components/common/Button';

function formatDuration(value, unit) {
  if (!value || !unit) return '';
  const label = String(unit).toLowerCase();
  return `${value} ${label}${value === 1 ? '' : 's'}`;
}

function formatSpeed(kbps) {
  if (!kbps) return 'Standard speed';
  return kbps >= 1000
    ? `${(kbps / 1000).toFixed(kbps % 1000 === 0 ? 0 : 1)} Mbps`
    : `${kbps} Kbps`;
}

export default function CaptivePortalPage() {
  const { token } = useParams();

  const [portal, setPortal] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [phone, setPhone] = useState(
    () => localStorage.getItem('netflow_customer_phone') || ''
  );
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutReference, setCheckoutReference] = useState(null);
  const [checkoutStatus, setCheckoutStatus] = useState('');
  const [checkoutMessage, setCheckoutMessage] = useState('');
  const [account, setAccount] = useState(null);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);
  const [loginError, setLoginError] = useState('');
  const loginSubmitted = useRef(false);

  useEffect(() => {
    let active = true;

    async function loadPortal() {
      try {
        setLoading(true);
        setError('');

        const { data } = await api.get(
          `/portal/${encodeURIComponent(token)}`
        );

        if (active) setPortal(data);
      } catch (err) {
        if (active) {
          setError(
            extractApiError(err, 'Unable to load this Wi-Fi portal.')
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPortal();

    return () => {
      active = false;
    };
  }, [token]);

  // Check PayHero payment and router provisioning status.
  useEffect(() => {
    if (!checkoutReference) return;

    let active = true;
    let checking = false;
    let attempts = 0;

    async function checkStatus() {
      if (checking || !active) return;

      checking = true;
      attempts += 1;

      try {
        const { data } = await api.get(
          `/portal/checkout/${encodeURIComponent(checkoutReference)}/status`
        );

        if (!active) return;

        setCheckoutStatus(data.status || '');
        setCheckoutMessage(data.message || '');

        if (data.status === 'ACTIVE') {
          setAccount({
            username: data.username,
            password: data.password,
          });
        }

        if (
          data.status === 'ACTIVE' ||
          data.status === 'FAILED' ||
          data.status === 'PROVISIONING_FAILED'
        ) {
          active = false;
          return;
        }

        if (attempts >= 45) {
          setPollingTimedOut(true);
          active = false;
        }
      } catch (err) {
        if (active) {
          setCheckoutMessage(
            extractApiError(err, 'Unable to check payment status. Retrying...')
          );
        }
      } finally {
        checking = false;
      }
    }

    checkStatus();

    const interval = setInterval(() => {
      if (active) checkStatus();
    }, 8000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [checkoutReference]);

  // Automatically authenticate the customer with the MikroTik HotSpot.
  useEffect(() => {
    if (!account || loginSubmitted.current) return;

    const params = new URLSearchParams(window.location.search);
    const loginUrl = params.get('link-login-only');
    const originalUrl = params.get('link-orig') || 'http://google.com/';
    const chapId = params.get('chap-id');
    const chapChallenge = params.get('chap-challenge');

    if (!loginUrl || !chapId || !chapChallenge) {
      setLoginError(
        'Your payment succeeded, but the router login challenge was not received. Please reopen the Wi-Fi portal.'
      );
      return;
    }

    loginSubmitted.current = true;

    const chapResponse = md5(
      `${chapId}${account.password}${chapChallenge}`
    );

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = loginUrl;

    const fields = {
      username: account.username,
      password: chapResponse,
      dst: originalUrl,
      popup: 'true',
    };

    Object.entries(fields).forEach(([name, value]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value;
      form.appendChild(input);
    });

    document.body.appendChild(form);
    form.submit();
  }, [account]);

  async function startCheckout(event) {
    event.preventDefault();

    if (!selectedPackage || checkoutLoading || checkoutReference) return;

    setCheckoutLoading(true);
    setCheckoutError('');
    setCheckoutStatus('');
    setCheckoutMessage('');
    setPollingTimedOut(false);

    try {
      const { data } = await api.post(
        `/portal/${encodeURIComponent(token)}/checkout`,
        {
          packageId: selectedPackage,
          phone: phone.trim(),
        }
      );

      localStorage.setItem('netflow_customer_phone', phone.trim());
      setCheckoutReference(data.reference);
      setCheckoutStatus(data.status || 'PROCESSING');
      setCheckoutMessage(
        data.message || 'Check your phone for the M-Pesa payment prompt.'
      );
    } catch (err) {
      setCheckoutError(
        extractApiError(err, 'Could not start M-Pesa checkout. Please try again.')
      );
    } finally {
      setCheckoutLoading(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
          <p className="mt-4 text-sm text-slate-600">
            Loading Wi-Fi packages...
          </p>
        </div>
      </main>
    );
  }

  if (error || !portal) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Wi-Fi portal unavailable
          </h1>
          <p className="mt-3 text-sm text-slate-600">
            {error || 'This portal link is invalid or inactive.'}
          </p>
          <Button className="mt-6" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-2xl font-bold text-white">
            Wi
          </div>

          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
            Wi-Fi access
          </p>

          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            {selectedPackage && !checkoutReference ? 'Complete your payment' : portal.router?.name || 'Welcome'}
          </h1>

          <p className="mt-2 text-sm text-slate-600">
            {selectedPackage && !checkoutReference ? 'Enter your M-Pesa number to pay securely.' : 'Choose an internet package to get connected.'}
          </p>
        </header>

        {!portal.packages?.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="font-semibold text-slate-900">
              No packages available
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              There are currently no active HotSpot packages for this network.
            </p>
          </div>
        ) : (
          <section>
            {!selectedPackage && (
            <div className="grid gap-4 sm:grid-cols-2">
              {portal.packages.map((item) => {
                const selected = selectedPackage === item.id;

                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                      selected
                        ? 'border-brand-600 ring-2 ring-brand-600/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          {item.name}
                        </h2>

                        {item.description && (
                          <p className="mt-1 text-sm text-slate-500">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {selected && (
                        <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                          Selected
                        </span>
                      )}
                    </div>

                    <p className="mt-5 text-3xl font-bold text-slate-900">
                      KSh {Number(item.priceKes).toLocaleString('en-KE')}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                      <p>
                        Duration: {formatDuration(item.durationValue, item.durationUnit)}
                      </p>
                      <p>Download: {formatSpeed(item.downloadSpeedKbps)}</p>
                      <p>Upload: {formatSpeed(item.uploadSpeedKbps)}</p>

                      {item.dataAllowanceMb && (
                        <p>
                          Data allowance: {(
                            Number(item.dataAllowanceMb) / 1024
                          ).toFixed(2)} GB
                        </p>
                      )}
                    </div>

                    <Button
                      block
                      className="mt-5 w-full"
                      variant={selected ? 'secondary' : 'primary'}
                      disabled={Boolean(checkoutReference)}
                      onClick={() => {
                        setSelectedPackage(item.id);
                        setCheckoutError('');
                      }}
                    >
                      {selected ? 'Selected' : 'Choose package'}
                    </Button>
                  </article>
                );
              })}
            </div>

            )}

            {selectedPackage && !checkoutReference && (
              <form
                onSubmit={startCheckout}
                className="mt-6 rounded-xl border border-slate-200 bg-white p-6"
              >
                <div className="mb-5 rounded-xl bg-brand-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Selected package
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {portal.packages.find((item) => item.id === selectedPackage)?.name}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-brand-700">
                    KSh {Number(portal.packages.find((item) => item.id === selectedPackage)?.priceKes || 0).toLocaleString('en-KE')}
                  </p>
                </div>

                <h2 className="text-lg font-bold text-slate-900">
                  M-Pesa checkout
                </h2>

                <p className="mt-1 text-sm text-slate-600">
                  Enter the phone number that should receive your M-Pesa payment prompt.
                </p>

                <label className="mt-4 block text-sm font-medium text-slate-700">
                  M-Pesa phone number
                </label>

                <input
                  required
                  type="tel"
                  minLength={10}
                  maxLength={15}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="0712345678"
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                />

                {checkoutError && (
                  <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    {checkoutError}
                  </p>
                )}

                <Button
                  type="submit"
                  block
                  className="mt-5 w-full"
                  loading={checkoutLoading}
                  disabled={checkoutLoading}
                >
                  {checkoutLoading ? 'Sending payment request...' : 'Pay with M-Pesa'}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  className="mt-3 w-full"
                  disabled={checkoutLoading}
                  onClick={() => setSelectedPackage(null)}
                >
                  Change package
                </Button>
              </form>
            )}

            {checkoutReference && (
              <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6">
                {account ? (
                  <>
                    <h2 className="text-xl font-bold text-green-700">
                      Payment successful!
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                      Your payment is confirmed. Connecting your device to Wi-Fi...
                    </p>

                    {loginError && (
                      <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                        {loginError}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <h2 className="text-lg font-bold text-slate-900">
                      {checkoutStatus === 'FAILED'
                        ? 'Payment not completed'
                        : checkoutStatus === 'PROVISIONING_FAILED'
                          ? 'Router setup needs attention'
                          : checkoutStatus === 'PROVISIONING'
                            ? 'Payment received'
                            : 'Waiting for M-Pesa payment'}
                    </h2>

                    <p className="mt-2 text-sm text-slate-600">
                      {checkoutMessage}
                    </p>

                    {pollingTimedOut && (
                      <p className="mt-3 text-sm text-amber-700">
                        Automatic checking has paused. If you completed payment,
                        please contact the network provider to confirm your access.
                      </p>
                    )}

                    {checkoutStatus === 'PROCESSING' && (
                      <p className="mt-4 text-sm text-slate-500">
                        Check your phone and complete the M-Pesa prompt.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        <footer className="mt-10 text-center text-xs text-slate-400">
          Internet access provided by {portal.router?.name || 'this network'}.
        </footer>
      </div>
    </main>
  );
}
