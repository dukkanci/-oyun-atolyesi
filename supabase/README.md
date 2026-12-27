# Supabase kurulumu

1. Supabase Dashboard'da **SQL Editor**'ı açıp `migrations/20260510_private_workshops.sql` dosyasını bir kez çalıştırın. Bu migration `app_documents` tablosunu, üye-temelli RLS kurallarını, davet/ayrılma RPC'lerini ve özel dosya bucket'ını oluşturur.
2. Atölye oluşturmayı oturumdaki Supabase kullanıcısına bağlayan RPC ve RLS öncesi üyelik eşlemesini kurmak için `migrations/20261226_fix_workshop_insert_identity.sql` dosyasını da çalıştırın. Bu ek migration güvenle tekrar çalıştırılabilir.
3. Davet koduyla katılma ve atölyeden ayrılma işlemlerindeki üye sayımı düzeltmesi için `migrations/20261226_fix_invite_membership_counts.sql` dosyasını çalıştırın.
4. Atölye kurucusunun üyeleri listeden çıkarabilmesi için `migrations/20261226_remove_workshop_member.sql` dosyasını çalıştırın.
5. Herkese açık lobi listesini, güvenli lobi özetlerini ve gerçek zamanlı güncellemeleri etkinleştirmek için `migrations/20261226_public_workshop_lobbies.sql` dosyasını çalıştırın. Davet kodu olmayan mevcut atölyelere kod üretilir; her lobiye girmek için o atölyenin kodu gerekir.
6. Kullanıcı adı hesaplarını ve sunucu tarafında benzersiz rastgele kullanıcı adlarını etkinleştirmek için `migrations/20261227_username_accounts.sql` dosyasını SQL Editor’da çalıştırın.
7. E-posta adreslerinin kullanıcı adı üzerinden bulunmasını sağlayan eski RPC'yi kaldırmak için `migrations/20261227_email_login_privacy.sql` dosyasını da çalıştırın. Uygulama e-postayı sadece Supabase Auth ile girişte kullanır; e-posta adresleri kullanıcıya açık RPC ile sorgulanamaz.
8. Bir kullanıcı adı değiştirildikten sonra yeniden alınamaması ve her normalize edilmiş adın yalnızca bir defa kullanılabilmesi için `migrations/20261227_username_history.sql` dosyasını çalıştırın. Migration mevcut hesap adlarını rezerve eder; geçmişte değiştirilmiş ama artık hesaplarda bulunmayan adlar geriye dönük bulunamaz. Bundan sonra eski adını değiştiren kullanıcı da dahil olmak üzere hiç kimse kullanılmış adı tekrar alamaz.
10. `admin07onur` hesabına tüm atölyeleri açma ve silme yetkisi vermek için `migrations/20261227_admin_workshop_management.sql` dosyasını çalıştırın. Önceki uygulama sürümünde bu kullanıcı adıyla kalıcı hesabı oluşturun (veya mevcut olduğundan emin olun), ardından migration'ı yeni uygulama sürümünü yayımlamadan önce çalıştırın. Migration mevcut hesabı yönetici olarak kaydeder ve adı başkalarının almasını engeller.
11. **Authentication** ayarlarında:
   - Anonymous Sign-Ins seçeneğini etkinleştirin.
   - Email sağlayıcısını etkinleştirin.
   - Email signups seçeneğini etkinleştirin.
   - E-posta ile hesap açılışının anında tamamlanması için e-posta doğrulamasını kapatın.
   Uygulama misafir için anonim oturum açar. Kalıcı hesaba geçişte bu oturumu aynı kullanıcı kimliğiyle gerçek e-posta ve şifreye dönüştürür; e-posta tek hesaba, her hesap da tek kullanıcı adına bağlanır. Şifreleri Supabase Auth güvenli şekilde hashler.
12. GitHub deposunda **Settings → Secrets and variables → Actions → Variables** bölümüne şu public değerleri ekleyin:
   - `SUPABASE_URL` — Supabase Project URL
   - `SUPABASE_ANON_KEY` — Project API bölümündeki public anon/publishable key
13. Değişiklikleri `main` dalına alınca GitHub Pages workflow'u uygulamayı yayımlar. Değerler eklenmemişse workflow dağıtımı durdurur.

`service_role` anahtarını kullanmayın; tarayıcıya veya repoya koymayın. Lobiler herkese açık ad, üye sayısı ve oluşturulma tarihiyle listelenir; üye kimlikleri, davet kodları ve atölye içerikleri listede açığa çıkmaz. Atölye kayıtları ve Storage dosyaları yalnızca üyelerine açıktır ve Supabase'de saklanır. Tarayıcı verileri silinirse yeni anonim oturumla lobiler yeniden yüklenebilir; atölyeye ve içeriğine erişmek için davet koduyla tekrar katılmak gerekir. Eski not, sohbet ve dosyalar ilk atölye açılışında ayrıca onay istenerek seçilen atölyeye aktarılır; reddedilirse yerel kopya korunur.

Anonim kimlik tarayıcı oturumunda saklanır. Oturumu kapatıp yeni anonim kimlik oluşturulduğunda, üyeliği geri almak için atölye davet koduyla yeniden katılmak gerekir.
