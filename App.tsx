import React, {useEffect, useRef, useState} from 'react';
import {
  AppState, NativeEventEmitter, NativeModules, StatusBar, StyleSheet,
  Text, View,
} from 'react-native';
import WebView, {type WebViewMessageEvent} from 'react-native-webview';

type Balance = {
  free: number;
  paid: number;
  packs: number[];
  revision: number;
  cloudGame?: string;
};
type Session = {
  html: string;
  game?: string;
  balance: Balance;
};
type StoreRequest = {
  id?: number;
  action: 'products' | 'purchase' | 'spend' | 'save';
  product?: string;
  amount?: number;
  game?: string;
  bootstrap?: boolean;
};
const store = NativeModules.DominoWordsStore;

export default function App() {
  const web = useRef<WebView<object>>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState(false);
  const [launch, setLaunch] = useState(0);

  function send(message: object) {
    web.current?.injectJavaScript(
      'window.receiveNative?.(' + JSON.stringify(message) + '); true;',
    );
  }

  useEffect(() => {
    let active = true;
    const balance = new NativeEventEmitter(store).addListener(
      'DominoWordsBalance', value => send({balance: value}),
    );
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') {
        store.refresh().then((value: Balance) => send({balance: value})).catch(() => {});
      }
    });
    store.session().then((value: Session) => {
      if (active) setSession(value);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
      balance.remove();
      foreground.remove();
    };
  }, []);

  async function receive(event: WebViewMessageEvent) {
    let request: StoreRequest;
    try {
      request = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    function write<T>(operation: () => Promise<T>): Promise<T> {
      const pending = writes.current.then(operation);
      writes.current = pending.catch(() => {});
      return pending;
    }

    try {
      switch (request.action) {
        case 'products':
          send({id: request.id, products: await store.products()});
          break;
        case 'purchase':
          send({id: request.id, ...await store.purchase(request.product)});
          break;
        case 'spend':
          send({id: request.id, balance: await write<Balance>(() => store.spend(request.amount, request.game))});
          break;
        case 'save':
          await write(() => store.save(request.game, request.bootstrap === true));
          break;
      }
    } catch {
      send({id: request.id, error: request.action,
        message: 'Couldn’t complete that action. Please try again.'});
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      {session ? (
        <WebView<object>
          key={launch}
          ref={web}
          source={{html: session.html.replace("<head>", "<head><script>window.dominoWordsSession=" + JSON.stringify({game: session.game, balance: session.balance}).replace(/</g,"\\u003c") + ";<\/script>")}}
          onMessage={receive}
          onLoadEnd={() => {
            store.refresh().then((value: Balance) => send({balance: value})).catch(() => {});
          }}
          onContentProcessDidTerminate={() => {
            writes.current.then(() => store.session()).then((value: Session) => {
              setSession(value);
              setLaunch(current => current + 1);
            }).catch(() => {
              setSession(undefined);
              setError(true);
            });
          }}
          onShouldStartLoadWithRequest={request => request.url === 'about:blank'}
          originWhitelist={['*']}
          scrollEnabled={true}
          bounces={false}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          allowsInlineMediaPlayback
          style={styles.gameWebView}
          containerStyle={styles.gameWebView}
        />
      ) : (
        <Text style={styles.status}>
          {error ? 'The saved game couldn’t be opened. Reopen the app to try again.' : 'Domino Words'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: '#19162d', justifyContent: 'center'},
  gameWebView: {flex: 1, backgroundColor: '#19162d'},
  status: {color: '#fff9e3', textAlign: 'center', fontWeight: 'bold'},
});
