# Supabase kurulumu

1. Supabase Dashboard'da **SQL Editor**'ı açıp `migrations/20260510_private_workshops.sql` dosyasını bir kez çalıştırın. Bu migration `app_documents` tablosunu, üye-temelli RLS kurallarını, davet/ayrılma RPC'lerini ve özel dosya bucket'ını oluşturur.
2. Atölye oluşturmayı oturumdaki Supabase kullanıcısına bağlayan RPC ve RLS öncesi üyelik eşlemesini kurmak için `migrations/20261226_fix_workshop_insert_identity.sql` dosyasını da çalıştırın. Bu ek migration güvenle tekrar çalıştırılabilir.
3. Davet koduyla katılma ve atölyeden ayrılma işlemlerindeki üye sayımı düzeltmesi için `migrations/20261226_fix_invite_membership_counts.sql` dosyasını çalıştırın.
4. Atölye kurucusunun üyeleri listeden çıkarabilmesi için `migrations/20261226_remove_workshop_member.sql` dosyasını çalıştırın.
5. **Authentication** ayarlarında anonim girişleri etkinleştirin. Uygulama, her tarayıcı için ayrı bir anonim kullanıcı oluşturur; kullanıcı adı yalnızca görünen addır.
6. GitHub deposunda **Settings → Secrets and variables → Actions → Variables** bölümüne şu public değerleri ekleyin:
   - `SUPABASE_URL` — Supabase Project URL
   - `SUPABASE_ANON_KEY` — Project API bölümündeki public anon/publishable key
7. Değişiklikleri `main` dalına alınca GitHub Pages workflow'u uygulamayı yayımlar. Değerler eklenmemişse workflow dağıtımı durdurur.

`service_role` anahtarını kullanmayın; tarayıcıya veya repoya koymayın. Atölye kayıtları ve Storage dosyaları yalnızca atölye üyelerine açıktır. Var olan tarayıcıdaki atölye listesi oturum sahibiyle taşınır. Eski not, sohbet ve dosyalar ilk atölye açılışında ayrıca onay istenerek seçilen atölyeye aktarılır; reddedilirse yerel kopya korunur.

Anonim kimlik tarayıcı oturumunda saklanır. Oturumu kapatıp yeni anonim kimlik oluşturulduğunda, üyeliği geri almak için atölye davet koduyla yeniden katılmak gerekir.
